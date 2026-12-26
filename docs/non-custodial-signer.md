# Optional non-custodial live execution

This repository is paper-by-default. The calculator runs offline, and the examples only create, list, replay and close **paper** grids with simulated funds.

If you later move a tested grid to live Solana trading, OpenGrid executes swaps through Jupiter, and the signing key stays in **your own AWS Policy Signer**:

1. You deploy the AWS Policy Signer (a policy engine plus a signing key) into your own AWS account. The MCP tool `signer_setup` lists the CloudFormation template, IAM policy and `lambda.zip` URLs.
2. You link that signer to your OpenGrid account (`signer_aws_register` takes the signer URL, a bearer token and the signer code hash). The bearer token is never returned.
3. You register the wallet by **public key** only (`register_wallet` takes `publicKey` and `signerType`). Never paste a private key into a script, `.env` file, chat or MCP client.
4. Grid orders are signed inside your AWS Policy Signer under the policy you set, so OpenGrid never holds your private keys.

Check `signer_status` to see whether a signer is linked. Live trading is optional and is not exercised by any script in this repo.

Further reading: [How to run a non-custodial grid bot, step by step](https://docs.opengrid.us/articles/127-how-to-run-a-non-custodial-grid-bot-step-by-step.html).
