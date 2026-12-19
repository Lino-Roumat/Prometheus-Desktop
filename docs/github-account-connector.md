# GitHub account connector (device authorization)

Prometheus connects directly to GitHub using a registered GitHub App. Neither a client secret nor a private key should be bundled in the desktop app. The existing read-only GitHub MCP token connector remains available.

## App registration (maintainer)
- In GitHub developer settings, create a GitHub App with Device Flow enabled, webhooks disabled, and user token expiration enabled.
- Set repository permissions: Metadata read, Contents read/write, Pull requests read/write, Issues read/write. Use the narrow repository creation permission if available; otherwise Administration read/write is required for repository creation. No workflow permission is needed.
- Install the app on repositories that it should be allowed to access. Start with a test account or test repository.
- The GitHub App Client ID is public and is bundled in the Rust backend. Never share the client secret or private key.

## User flow
In Settings → Tools & Connectors → GitHub account, select Connect. The public Client ID is bundled in the Rust backend. Use Install GitHub App to grant access to selected repositories. The initial app registration is private to the maintainer’s account; public installs require changing the app visibility. Enter the displayed code in the browser and authorize the GitHub App. If necessary, install the app from GitHub's app settings. The selected tools are available to local models; enable remote models explicitly if desired.

Device codes remain in Rust and expire. Access and refresh tokens are stored together in the operating system credential store, with refresh performed locally. Each connector tool requires the existing explicit approval. Local-only mode blocks all connector tools. Disconnect removes credentials from the PC; revoke the GitHub App from GitHub Settings → Applications to revoke access server-side.

## Initial capabilities and limits
List accessible repositories, inspect repository/branch/file metadata, create a personal repository, create branches, commit small text files, open draft PRs, create draft or public releases, and create issues. Select up to eight tools at a time. Writes never retry automatically. A cancelled write may already have reached GitHub: check the repository before repeating it. Files are currently bounded by the existing tool argument budget; this is not yet a full Git checkout/build/release pipeline or binary asset uploader. No deletion, merges, or workflow editing.

The scope of access also depends on GitHub App installation settings; newly created repositories may need to be added to the installation.
