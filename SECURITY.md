# Reporting a vulnerability

[Report a vulnerability privately on GitHub](https://github.com/imagine-art/OpenKrea/security/advisories/new). You can also open **Security → Report a vulnerability** in this repository. Keep details out of public issues, pull requests and chat while maintainers investigate.

Please include whatever you know about the following.

- The release tag or commit, operating system and browser.
- Where the problem occurs, such as the website, downloaded studio, runner or a model adapter.
- Steps to reproduce it with sample data, the impact and any workaround.

Remove API keys, pairing tokens, private media and personal information from examples and logs. Use the private GitHub thread for follow-up and to coordinate disclosure.

## If a secret was exposed

Stop the launcher or runner to invalidate its pairing token. If a provider key was exposed, revoke it with the provider, review account activity and create a replacement. Restarting OpenKrea alone cannot revoke a provider key.

For installation problems or ordinary bugs, see [Support](SUPPORT.md).
