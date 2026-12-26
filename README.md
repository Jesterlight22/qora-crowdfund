# QoraCrowdfund

All-or-nothing SOL crowdfunding for Solana, written in
[Qora](https://github.com/Qorasdk/Qora) (`.qora` source in
[`main.qora`](main.qora)). Built for Qora Developer Grant #001 and deployed
on **Solana Devnet**.

A creator opens a campaign with a lamport goal and a slot deadline.
Contributors fund the campaign PDA; each contributor gets their own
contribution PDA so refunds are tracked per wallet. If the goal is met, the
creator claims the pooled lamports exactly once. If the deadline passes with
the goal unmet, every contributor pulls back exactly what they put in. A
campaign that never received a contribution can be cancelled by its creator.

## Devnet deployment

- **Program ID:** `GyvW6YsFpoWukpXTSzeHp9q4LE3oJ87KSabMBQ5kN4DP`
- **Cluster:** Solana Devnet (`https://api.devnet.solana.com`)
- **Explorer:** https://explorer.solana.com/address/GyvW6YsFpoWukpXTSzeHp9q4LE3oJ87KSabMBQ5kN4DP?cluster=devnet
- **Artifact:** `build/program.so`, 108,736 bytes, sha256
  `faa7b9218307f08c248d4844e1858d41304d5bc221c4a025d84ee4bfc40bfbfa`
  (Qora 0.1.0, `qora build --release`, sbpfv3 target)

### Transaction evidence

Full machine-readable evidence (signatures, explorer links, decoded account
state before/after) is in
[`evidence/devnet-run.json`](evidence/devnet-run.json), produced by
[`scripts/demo.mjs`](scripts/demo.mjs).

| Step | Result | Transaction |
|------|--------|-------------|
| deploy program | success | [9BP3rXkr...](https://explorer.solana.com/tx/9BP3rXkrVDHiE981Qs54M3P3rY6fP9ijK4DWv1gqfij4LGDJ2CZV7j9iw3Yv6BgyS8QBWa9hgrZ2XRHM266sfKM?cluster=devnet) |
| A.create_campaign | success | [49PLvXMj...](https://explorer.solana.com/tx/49PLvXMjcGNaKctsRhoJGoK4J5ikD7K7wXhT6m2iXxe1LGj1r3GmUhkz6o8JyAgpFDffQFgsWHisDmoqk4g9vWRc?cluster=devnet) |
| A.contribute alice 0.02 SOL | success | [3rkpN4gG...](https://explorer.solana.com/tx/3rkpN4gG5my9uzUQmrVg8PxR72N7pTpAKifchLuySt2oiz2peDKoN8zysVWkmHZxYnuSvryWDo1hbhn6atKNcgQF?cluster=devnet) |
| A.contribute bob 0.005 SOL | success | [2emudc6c...](https://explorer.solana.com/tx/2emudc6cLbtzWu4miPJJmXKyxVmBDLt1KK17kw6aKCKJJZUooj8cg9nnqGDXpiRPpt8VS6e9yn7eJnzLiafPv79t?cluster=devnet) |
| A.top_up alice 0.005 SOL | success | [2GUMam1e...](https://explorer.solana.com/tx/2GUMam1eLXDNuBynJTTCPzpTZgAE9sCDSvbq6iMikuLFLEgioejXq7ZQGfGC4wuTPBLRQuKgG5cLK4JtejJZsL4w?cluster=devnet) |
| A.refund bob before deadline (rejected) | rejected | [2pKfyHRc...](https://explorer.solana.com/tx/2pKfyHRc63JTqb2MchxUL8W33LUJfgwhcgLsbot4CWV49bN6aPpgqGQfKoct97L7ujD4yPRrQFDfk3fcQXhKYtNY?cluster=devnet) |
| A.claim_funds creator | success | [3gcGHUeA...](https://explorer.solana.com/tx/3gcGHUeA9LViNrVczRtRB1oxhvpHxDmUsrfeYH4ZYAMbw74tdyEgtJGbiucygt26QpooDu3fJcubdUgdD4vGLaxk?cluster=devnet) |
| B.create_campaign short deadline | success | [4YZZvmvN...](https://explorer.solana.com/tx/4YZZvmvNqK1xKRqVjMUxkBgNxEB9kvPRSwocqgzoiomKS2FmDqNJ8GTHEZueSuDeF5K4Lpq4dFkh75ktYBvNbysG?cluster=devnet) |
| B.contribute alice 0.01 SOL | success | [4vGR431U...](https://explorer.solana.com/tx/4vGR431UyT3eayrSVivH5E7ZvLHJSTg6FfmbxQSPNJYw2npAL88QwMmhynGxPtwTwpKHEP6JT5v8BC4JK7VtcTSH?cluster=devnet) |
| B.claim_funds goal not met (rejected) | rejected | [63je4G6F...](https://explorer.solana.com/tx/63je4G6F6oBoPrpAe3XeDLcyXdBxVn7oAPwHfDUJFnDmjHtozJ1oxVFDFsZAeMUpmC4b4B9fp6NFc7kwUXoT6Aex?cluster=devnet) |
| B.refund alice | success | [K5qs4AnX...](https://explorer.solana.com/tx/K5qs4AnX1fpfK1AT15Ye55QtGj972SGwaxTD55i3w4nrX6GAb2oDUAcrv4LvcVX8ZeNufi6rFoQLmXBReipytwA?cluster=devnet) |
| B.refund alice twice (rejected) | rejected | [a8nk8mHo...](https://explorer.solana.com/tx/a8nk8mHoDQvjNRzysKbhaw38mCoMd9EAesH4UeJHJMoChRCLbSczCPsJJEGzt4pzNQBjzNG2ecFqPsaXDSpKE4X?cluster=devnet) |
| C.create_campaign | success | [na2UqWdE...](https://explorer.solana.com/tx/na2UqWdEqNMFVoEMbGEtBaZD28Cfro5VxoAHZCJv5sXNwSPz5V5nzhcnGbRYHfNAkja4ebpKzPdJtoQAodTeYtu?cluster=devnet) |
| C.cancel_campaign | success | [3UvNbqKd...](https://explorer.solana.com/tx/3UvNbqKdk7TJmtZnTLhhXo9A4E2zfiwWWNcq82oxTaVZCNzaiQRR8B6XzNn6VHpQbbbYmyJeCzTEcuu3tQz8wZpa?cluster=devnet) |

Rejected transactions carry custom Qora errors: `1034` = `RefundNotAvailable`,
`1032` = `GoalNotMet`, `1035` = `AlreadyRefunded` (error base 1027 for
`CrowdfundError`). Final decoded state: campaign A `Claimed` with
30,000,000 lamports raised by 2 contributors; campaign B refunded back to
`total_raised = 0` with the contribution marked `refunded = true`; campaign
C `Cancelled`.

## Instructions

| # | Instruction | Who | What it does |
|---|-------------|-----|--------------|
| 0 | `create_campaign(campaign_id, goal_lamports, duration_slots, bump)` | creator | Creates campaign PDA `["campaign", creator, campaign_id]`, sets `deadline_slot = slot() + duration_slots` (max 10,000,000 slots). Goal and duration must be non-zero. |
| 1 | `contribute(creator, campaign_id, amount, bumps)` | contributor | First contribution from a wallet: creates contribution PDA `["contribution", campaign, contributor]`, moves lamports into the campaign PDA via System Program CPI. Rejected after the deadline or when the campaign is not `Open`. |
| 2 | `top_up(creator, campaign_id, amount, bumps)` | contributor | Additional contribution into an existing contribution PDA. |
| 3 | `claim_funds(campaign_id, bump)` | creator | If `total_raised >= goal`, flips status to `Claimed` and transfers the pooled lamports to the creator. One-shot: a second claim and any later refund are rejected. |
| 4 | `refund(creator, campaign_id, bumps)` | contributor | After the deadline, if the goal was not met, returns the contributor's exact amount and marks the contribution refunded. One refund per contribution. |
| 5 | `cancel_campaign(campaign_id, bump)` | creator | Cancels a campaign with zero contributions. Funded campaigns cannot be cancelled. |

State accounts:

- `Campaign { creator, campaign_id, goal_lamports, deadline_slot,
  total_raised, contributor_count, status: Open|Claimed|Cancelled, bump }`
- `Contribution { campaign, contributor, amount, refunded, bump }`

Safety properties enforced in Qora source and by the generated runtime:

- Checked arithmetic everywhere: overflow/underflow abort the transaction.
- PDA seeds + canonical bump validation on every instruction; `has_one`
  checks bind contributions to their contributor and campaign, and claims /
  cancels to the creator.
- Signer and writable capabilities are declared in the source
  (`Mut<Signer>`, `Mut<PDA<...>>`, `Init<PDA<...>>`) and validated at
  runtime, including program ownership, discriminator, exact size and rent
  exemption of typed accounts.
- Status transitions are one-way (`Open -> Claimed` or `Open -> Cancelled`),
  so claim/refund races resolve deterministically.
- Custom errors (`GoalNotMet`, `RefundNotAvailable`, `AlreadyRefunded`, ...)
  and events (`CampaignCreated`, `Contributed`, `FundsClaimed`, `Refunded`,
  `CampaignCancelled`) for every transition.

## Setup

Requirements: Rust stable via rustup (Qora pins 1.100.1), the Qora compiler,
Solana platform-tools v1.57 registered as the `solana` rustup toolchain (for
the SBF build), Solana CLI 4.5.0 (for deploy), Node 24 (for the demo client).

```sh
# 1. Install Qora
git clone https://github.com/Qorasdk/Qora.git
cd Qora
cargo install --path crates/qora-cli --locked

# 2. Install Solana platform-tools v1.57 and register it
#    (https://github.com/anza-xyz/platform-tools/releases/tag/v1.57)
rustup toolchain link solana /path/to/platform-tools/rust

# 3. Check + build this program
cd qora-crowdfund
qora check
qora build --release
# -> build/program.so, build/program.idl.json, build/program.manifest.json
```

## Deploy (devnet only)

Use a throwaway devnet keypair funded from a devnet faucet. Never deploy
with a wallet that holds real funds, and never point this at mainnet: Qora
0.1.0 is experimental and this program is unaudited.

```sh
solana-keygen new --no-bip39-passphrase --outfile .keys/deployer.json
solana-keygen new --no-bip39-passphrase --outfile .keys/program.json
# fund .keys/deployer.json with devnet SOL (faucet.solana.com), then:
solana program deploy build/program.so \
  --program-id .keys/program.json \
  -k .keys/deployer.json \
  --url devnet
```

Deploying the 108,736-byte artifact locked about 0.28 SOL as program-data
rent on devnet; the buffer rent is recycled into the program-data account
during deployment, so a deployer balance a little above 0.28 SOL plus fees
was sufficient in practice.

## Run the demo / integration test

The demo exercises three campaigns end to end, including three transactions
that must be rejected on-chain (refund before deadline, claim with goal
unmet, double refund). Rejected transactions are submitted with
`skipPreflight` so the failure has a real confirmed signature.

```sh
npm install
# throwaway devnet wallets: .keys/creator.json, .keys/alice.json, .keys/bob.json
# each funded with at least 0.05 devnet SOL
PROGRAM_ID=<deployed program id> npm run demo
# writes evidence/devnet-run.json
```

## Limitations

- Devnet only. Qora 0.1.0 is an experimental toolchain; neither it nor this
  program has been audited. Do not use with real funds.
- Native SOL only; no SPL token support.
- The creator may claim as soon as the goal is met, before the deadline;
  after a claim, refunds are impossible by design.
- Campaign and contribution PDAs are never closed, so their rent stays
  locked. A `close` instruction would need a runtime primitive Qora 0.1.0
  does not expose (`transfer_lamports` preserves the rent minimum).
- One contribution account per wallet per campaign; use `top_up` for
  additional amounts.
- Deadlines are slot-based, not wall-clock based.

## License

Apache-2.0, same as Qora.
