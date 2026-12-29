# Workspace

Review a workflow with a team, exchange comments and reopen earlier versions. Use your team's studio address. A static copy of OpenKrea needs a separate workspace server to share projects.

## Share a project

1. Open your invite link and use **Create account and join** or **Sign in and join**. If you manage invitations, open **Team → Invite someone**, choose the role and use **Create invite link**. Share that link privately with the intended recipient.
2. In the [Workflow editor](graph.md), review the media and prompts in your project. Choose **Share with team** and check who can edit it.
3. In **Workspace → Shared projects**, search by name or brief. Open a project to read comments and review revisions. **Open workflow** returns to the editor. Use the version buttons to inspect an earlier revision.
4. Use **Share apps** for a reusable [app](apps.md) or **Style library** to manage shared styles. Available controls depend on your role.

## Start a local workspace

From a [source checkout](../getting-started.md#run-from-source), install the studio and workspace dependencies, build the site and start the server.

```sh
npm ci
npm ci --prefix runtime
npm ci --prefix workspace
npm run build
npm --prefix workspace start
```

Open the printed address on that computer and choose **Create workspace** to set up the first owner account. For a shared site, configure an HTTPS proxy that preserves the public Host header, set `OPENKREA_WORKSPACE_ORIGIN` to the public origin and restart the workspace. [Files](files.md) stays tied to each browser and address. Export personal work before moving between sites.

[Open Workspace](https://imagine-art.github.io/OpenKrea/#workspace) · [All tools](README.md)
