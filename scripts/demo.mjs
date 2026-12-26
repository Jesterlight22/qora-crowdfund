// End-to-end demo / integration test for QoraCrowdfund.
//
// Runs the full lifecycle against a deployed program:
//   campaign A (funded):  create -> contribute x2 -> top_up
//                         -> refund-too-early (rejected) -> claim_funds
//   campaign B (failed):  create -> contribute -> wait for deadline
//                         -> refund -> refund again (rejected)
//   campaign C (empty):   create -> cancel_campaign
//
// Usage:
//   PROGRAM_ID=<id> RPC_URL=https://api.devnet.solana.com node scripts/demo.mjs
//
// Keypairs are read from KEYS_DIR (default ./.keys): creator.json,
// alice.json, bob.json. These must be throwaway devnet wallets funded with
// devnet SOL. Never point this at mainnet or at a wallet holding real funds.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

const RPC_URL = process.env.RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey(
  process.env.PROGRAM_ID || process.argv[2] || (() => { throw new Error("set PROGRAM_ID"); })()
);
const KEYS_DIR = process.env.KEYS_DIR || ".keys";
const EVIDENCE_OUT = process.env.EVIDENCE_OUT || "evidence/devnet-run.json";
const CLUSTER = RPC_URL.includes("devnet") ? "devnet" : RPC_URL.includes("127.0.0.1") || RPC_URL.includes("localhost") ? "custom" : "devnet";

const connection = new Connection(RPC_URL, "confirmed");

function loadKeypair(name) {
  const secret = JSON.parse(readFileSync(`${KEYS_DIR}/${name}.json`, "utf8"));
  return Keypair.fromSecretKey(Uint8Array.from(secret));
}
const creator = loadKeypair("creator");
const alice = loadKeypair("alice");
const bob = loadKeypair("bob");

// ---- Qora ABI v2 encoding helpers (u32 opcode + fixed-width LE args) ----
const u64 = (v) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; };
const u8 = (v) => Buffer.from([v]);
const addr = (pk) => pk.toBuffer();
function ixData(opcode, parts) {
  const head = Buffer.alloc(4);
  head.writeUInt32LE(opcode);
  return Buffer.concat([head, ...parts]);
}
const meta = (pubkey, isSigner, isWritable) => ({ pubkey, isSigner, isWritable });

function campaignPda(creatorPk, campaignId) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("campaign"), creatorPk.toBuffer(), u64(campaignId)],
    PROGRAM_ID
  );
}
function contributionPda(campaignPk, contributorPk) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("contribution"), campaignPk.toBuffer(), contributorPk.toBuffer()],
    PROGRAM_ID
  );
}

const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function explorer(sig) {
  return CLUSTER === "devnet"
    ? `https://explorer.solana.com/tx/${sig}?cluster=devnet`
    : sig;
}

async function confirmByPolling(sig, lastValidBlockHeight) {
  // Poll over HTTP instead of websocket subscriptions, which some
  // proxied environments cannot carry.
  for (;;) {
    const { value } = await connection.getSignatureStatuses([sig], {
      searchTransactionHistory: true,
    });
    const status = value[0];
    if (status?.err) return status;
    if (
      status?.confirmationStatus === "confirmed" ||
      status?.confirmationStatus === "finalized"
    ) {
      return status;
    }
    const height = await connection.getBlockHeight("confirmed");
    if (height > lastValidBlockHeight) {
      throw new Error(`transaction ${sig} expired before confirmation`);
    }
    await sleep(1500);
  }
}

async function send(label, instruction, signers) {
  const tx = new Transaction().add(instruction);
  tx.feePayer = signers[0].publicKey;
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.sign(...signers);
  const sig = await connection.sendRawTransaction(tx.serialize());
  const status = await confirmByPolling(sig, lastValidBlockHeight);
  if (status.err) {
    throw new Error(`${label} failed on-chain: ${JSON.stringify(status.err)} (${sig})`);
  }
  results.push({ label, signature: sig, explorer: explorer(sig), status: "success" });
  console.log(`OK   ${label}: ${sig}`);
  return sig;
}

// Submit a transaction that must be rejected on-chain. skipPreflight lets it
// land so the failure has a real confirmed signature as evidence.
async function sendExpectFailure(label, instruction, signers) {
  const tx = new Transaction().add(instruction);
  tx.feePayer = signers[0].publicKey;
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.sign(...signers);
  const sig = await connection.sendRawTransaction(tx.serialize(), {
    skipPreflight: true,
  });
  await confirmByPolling(sig, lastValidBlockHeight);
  const receipt = await connection.getTransaction(sig, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  const err = receipt?.meta?.err;
  if (!err) throw new Error(`${label}: expected on-chain failure but tx succeeded`);
  results.push({
    label,
    signature: sig,
    explorer: explorer(sig),
    status: "rejected",
    error: JSON.stringify(err),
    logs: receipt.meta.logMessages,
  });
  console.log(`FAIL ${label} (expected): ${sig} err=${JSON.stringify(err)}`);
  return sig;
}

function decodeCampaign(data) {
  let o = 8; // discriminator
  const creatorPk = new PublicKey(data.subarray(o, o + 32)); o += 32;
  const campaignId = data.readBigUInt64LE(o); o += 8;
  const goal = data.readBigUInt64LE(o); o += 8;
  const deadline = data.readBigUInt64LE(o); o += 8;
  const total = data.readBigUInt64LE(o); o += 8;
  const count = data.readBigUInt64LE(o); o += 8;
  const status = data[o]; o += 1;
  const bump = data[o];
  return {
    creator: creatorPk.toBase58(),
    campaign_id: campaignId.toString(),
    goal_lamports: goal.toString(),
    deadline_slot: deadline.toString(),
    total_raised: total.toString(),
    contributor_count: count.toString(),
    status: ["Open", "Claimed", "Cancelled"][status],
    bump,
  };
}
function decodeContribution(data) {
  let o = 8;
  const campaign = new PublicKey(data.subarray(o, o + 32)); o += 32;
  const contributor = new PublicKey(data.subarray(o, o + 32)); o += 32;
  const amount = data.readBigUInt64LE(o); o += 8;
  const refunded = data[o] !== 0; o += 1;
  const bump = data[o];
  return {
    campaign: campaign.toBase58(),
    contributor: contributor.toBase58(),
    amount: amount.toString(),
    refunded,
    bump,
  };
}
async function fetchCampaign(pk) {
  const info = await connection.getAccountInfo(pk, "confirmed");
  if (!info) throw new Error(`campaign account ${pk} not found`);
  return { ...decodeCampaign(info.data), lamports: info.lamports, owner: info.owner.toBase58() };
}
async function fetchContribution(pk) {
  const info = await connection.getAccountInfo(pk, "confirmed");
  if (!info) throw new Error(`contribution account ${pk} not found`);
  return { ...decodeContribution(info.data), lamports: info.lamports, owner: info.owner.toBase58() };
}

function createIx(campaignId, goal, durationSlots) {
  const [campaign, bump] = campaignPda(creator.publicKey, campaignId);
  return {
    campaign,
    bump,
    instruction: new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        meta(creator.publicKey, true, true),
        meta(campaign, false, true),
        meta(SystemProgram.programId, false, false),
      ],
      data: ixData(0, [u64(campaignId), u64(goal), u64(durationSlots), u8(bump)]),
    }),
  };
}
function contributeIx(contributor, campaignId, amount, topUp) {
  const [campaign, campaignBump] = campaignPda(creator.publicKey, campaignId);
  const [contribution, contributionBump] = contributionPda(campaign, contributor.publicKey);
  return {
    campaign,
    contribution,
    instruction: new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        meta(contributor.publicKey, true, true),
        meta(campaign, false, true),
        meta(contribution, false, true),
        meta(SystemProgram.programId, false, false),
      ],
      data: ixData(topUp ? 2 : 1, [
        addr(creator.publicKey),
        u64(campaignId),
        u64(amount),
        u8(campaignBump),
        u8(contributionBump),
      ]),
    }),
  };
}
function claimIx(campaignId) {
  const [campaign, bump] = campaignPda(creator.publicKey, campaignId);
  return {
    campaign,
    instruction: new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [meta(creator.publicKey, true, true), meta(campaign, false, true)],
      data: ixData(3, [u64(campaignId), u8(bump)]),
    }),
  };
}
function refundIx(contributor, campaignId) {
  const [campaign, campaignBump] = campaignPda(creator.publicKey, campaignId);
  const [contribution, contributionBump] = contributionPda(campaign, contributor.publicKey);
  return {
    campaign,
    contribution,
    instruction: new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        meta(contributor.publicKey, true, true),
        meta(campaign, false, true),
        meta(contribution, false, true),
      ],
      data: ixData(4, [
        addr(creator.publicKey),
        u64(campaignId),
        u8(campaignBump),
        u8(contributionBump),
      ]),
    }),
  };
}
function cancelIx(campaignId) {
  const [campaign, bump] = campaignPda(creator.publicKey, campaignId);
  return {
    campaign,
    instruction: new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [meta(creator.publicKey, true, true), meta(campaign, false, true)],
      data: ixData(5, [u64(campaignId), u8(bump)]),
    }),
  };
}

async function main() {
  console.log(`RPC ${RPC_URL}`);
  console.log(`Program ${PROGRAM_ID.toBase58()}`);
  for (const [name, kp] of [["creator", creator], ["alice", alice], ["bob", bob]]) {
    const bal = await connection.getBalance(kp.publicKey, "confirmed");
    console.log(`${name} ${kp.publicKey.toBase58()} balance ${bal} lamports`);
    if (bal < 50_000_000) throw new Error(`${name} needs at least 0.05 devnet SOL`);
  }

  const baseId = BigInt(Math.floor(Date.now() / 1000));
  const idA = baseId;
  const idB = baseId + 1n;
  const idC = baseId + 2n;
  const state = {};

  // Campaign A: goal 0.03 SOL, long deadline. Funded, then claimed.
  let step = createIx(idA, 30_000_000n, 100_000n);
  await send("A.create_campaign", step.instruction, [creator]);
  state.campaignA = step.campaign.toBase58();

  step = contributeIx(alice, idA, 20_000_000n, false);
  await send("A.contribute alice 0.02 SOL", step.instruction, [alice]);
  state.contributionAliceA = step.contribution.toBase58();

  step = contributeIx(bob, idA, 5_000_000n, false);
  await send("A.contribute bob 0.005 SOL", step.instruction, [bob]);

  step = contributeIx(alice, idA, 5_000_000n, true);
  await send("A.top_up alice 0.005 SOL", step.instruction, [alice]);

  // Negative: refund before the deadline must be rejected.
  step = refundIx(bob, idA);
  await sendExpectFailure("A.refund bob before deadline (rejected)", step.instruction, [bob]);

  state.campaignA_beforeClaim = await fetchCampaign(new PublicKey(state.campaignA));
  console.log("A before claim", state.campaignA_beforeClaim);

  step = claimIx(idA);
  await send("A.claim_funds creator", step.instruction, [creator]);
  state.campaignA_afterClaim = await fetchCampaign(new PublicKey(state.campaignA));
  state.contributionAliceA_after = await fetchContribution(new PublicKey(state.contributionAliceA));
  console.log("A after claim", state.campaignA_afterClaim);

  // Campaign B: goal 0.1 SOL, deadline ~30 slots. Underfunded, refunded.
  step = createIx(idB, 100_000_000n, 30n);
  await send("B.create_campaign short deadline", step.instruction, [creator]);
  state.campaignB = step.campaign.toBase58();

  step = contributeIx(alice, idB, 10_000_000n, false);
  await send("B.contribute alice 0.01 SOL", step.instruction, [alice]);
  state.contributionAliceB = step.contribution.toBase58();

  const deadline = BigInt((await fetchCampaign(new PublicKey(state.campaignB))).deadline_slot);
  console.log(`B deadline slot ${deadline}, waiting...`);
  for (;;) {
    const slot = await connection.getSlot("confirmed");
    if (BigInt(slot) > deadline) break;
    await sleep(2000);
  }

  // Negative: claim on an underfunded campaign must be rejected.
  step = claimIx(idB);
  await sendExpectFailure("B.claim_funds goal not met (rejected)", step.instruction, [creator]);

  step = refundIx(alice, idB);
  await send("B.refund alice", step.instruction, [alice]);

  // Negative: second refund must be rejected.
  step = refundIx(alice, idB);
  await sendExpectFailure("B.refund alice twice (rejected)", step.instruction, [alice]);

  state.campaignB_afterRefund = await fetchCampaign(new PublicKey(state.campaignB));
  state.contributionAliceB_after = await fetchContribution(new PublicKey(state.contributionAliceB));
  console.log("B after refund", state.campaignB_afterRefund);

  // Campaign C: empty campaign cancelled by creator.
  step = createIx(idC, 50_000_000n, 100_000n);
  await send("C.create_campaign", step.instruction, [creator]);
  state.campaignC = step.campaign.toBase58();
  step = cancelIx(idC);
  await send("C.cancel_campaign", step.instruction, [creator]);
  state.campaignC_afterCancel = await fetchCampaign(new PublicKey(state.campaignC));

  const evidence = {
    program_id: PROGRAM_ID.toBase58(),
    rpc: RPC_URL,
    cluster: CLUSTER,
    ran_at: new Date().toISOString(),
    actors: {
      creator: creator.publicKey.toBase58(),
      alice: alice.publicKey.toBase58(),
      bob: bob.publicKey.toBase58(),
    },
    transactions: results,
    state,
  };
  mkdirSync(dirname(EVIDENCE_OUT), { recursive: true });
  writeFileSync(EVIDENCE_OUT, JSON.stringify(evidence, null, 2) + "\n");
  console.log(`Evidence written to ${EVIDENCE_OUT}`);
  console.log(JSON.stringify(evidence, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
