# Code signing policy

Block Rush v1.0.0 uses a self-signed certificate. SignPath Foundation has not signed this release. Unsigned CI artifacts are for testing only.

## Release responsibilities

- Author, reviewer and signing approver — [weixing29](https://github.com/weixing29).
- The maintainer reviews external changes, including build scripts and workflows, before merging. Release signing requires manual approval and multi-factor authentication for participating accounts.
- Only BlockRush.exe built from this public repository may be submitted for signing. Check the source commit, release tag, product name and version against VERSION before approval. Publish the final SHA-256 digest alongside the signed binary.

## Privacy

The Windows game runs offline. It does not collect or transmit personal information, analytics or gameplay data. It does not install services or change system settings.
