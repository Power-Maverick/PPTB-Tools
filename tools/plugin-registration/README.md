# Plugin Registration

Register and manage Microsoft Dataverse plugin assemblies, custom workflow activities, SDK message processing steps, service endpoints, and webhooks.

## Table of Contents

- [Plugin Registration](#plugin-registration)
    - [UI Preview](#ui-preview)
    - [Features](#features)
    - [Installation](#installation)
    - [Development](#development)
    - [Usage in ToolBox](#usage-in-toolbox)
    - [Key Concepts](#key-concepts)
        - [Plugin Assemblies](#plugin-assemblies)
        - [SDK Message Processing Steps](#sdk-message-processing-steps)
        - [Service Endpoints](#service-endpoints)
        - [Managed Identities](#managed-identities)
        - [Custom APIs](#custom-apis)
    - [Technical Stack](#technical-stack)
    - [Troubleshooting](#troubleshooting)
    - [Contributing](#contributing)
    - [License](#license)
    - [Support](#support)

## UI Preview

![Plugin Registration demo](/assets/pluginRegistration.gif)

## Features

- ✅ React 18 with TypeScript
- ✅ Vite for fast development and optimized builds
- ✅ Register, update, and unregister plugin assemblies
- ✅ Manage SDK Message Processing Steps with full configuration
- ✅ Step Images support (pre/post entity images)
- ✅ Enable/disable steps without removal
- ✅ Service Endpoint Management (9 contract types supported)
- ✅ Webhook management with multiple auth types
- ✅ Custom workflow activities support
- ✅ Hierarchical tree view UI for organization
- ✅ Plugins/Endpoints filtering and toggling
- ✅ Dark/light theme support
- ✅ Unsecure and Secure Config management
- ✅ Managed identities for plug-in assemblies and packages: link, create, edit and delete identities
- ✅ Custom APIs: create, edit and delete APIs with their request parameters and response properties

## Installation

Install dependencies:

```bash
npm install
```

## Development

Run development server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

Preview production build:

```bash
npm run preview
```

### Publishing

The [Publish Tools workflow](../../.github/workflows/publish-tools.yml) builds, tests, and publishes `@power-maverick/tool-plugin-registration` publicly to npm when changes under `tools/` reach `main` and this package's version is not on npm yet. A merge that leaves the version unchanged publishes nothing, so bump the version in `package.json` to release.

To publish manually, open GitHub **Actions > Publish Tools > Run workflow**, select **main**, enter `plugin-registration` as the tool, and click **Run workflow**. Manual runs on other branches skip the publish job.

Configure an npm trusted publisher for this package using the `Power-Maverick/PPTB-Tools` repository and the `publish-tools.yml` workflow filename. The workflow uses OIDC rather than a stored npm token.

Keep the top-level `repository.url` in [package.json](./package.json) set to `git+https://github.com/Power-Maverick/PPTB-Tools.git`, with `repository.directory` set to `tools/plugin-registration`. npm verifies this repository against GitHub Actions provenance; `configurations.repository` is separate PPTB metadata and does not satisfy that check. A missing or mismatched npm repository URL causes an `E422` provenance verification failure.

After correcting a failed release's metadata, merge a new pull request or manually dispatch the workflow on the updated `main` branch to publish the corrected package. Re-running the original failed workflow uses its original commit, not the updated manifest.

## Usage in ToolBox

1. Build the tool:

    ```bash
    npm run build
    ```

2. The built files will be in the `dist/` directory:
    - `index.html` - Main entry point
    - `index.js` - Bundled application
    - `index.css` - Compiled styles

3. Install the tool in Power Platform ToolBox through the UI

4. Use Plugin Registration:
    - Register plugin assemblies by uploading .dll files
    - Configure SDK Message Processing Steps
    - Register pre/post entity images
    - Manage service endpoints and webhooks
    - Enable/disable steps for testing

## Key Concepts

### Plugin Assemblies

Plugin assemblies are compiled .NET libraries (.dll files) that implement the Dataverse plugin interface. The tool allows you to:

- **Register**: Upload a new assembly from your development environment
- **Update**: Replace an existing assembly with a new version
- **Unregister**: Remove an assembly (and its components)
- **View Types**: See all plugin classes available in the assembly

### SDK Message Processing Steps

SDK Message Processing Steps (plugin steps) bind your plugin code to specific Dataverse messages and events:

- **Message**: The Dataverse operation (Create, Update, Delete, etc.)
- **Entity**: The table the message applies to
- **Stage**: Pre-operation (before the transaction) or Post-operation (after)
- **Execution Mode**: Synchronous or Asynchronous
- **Unsecure Config**: Non-sensitive configuration passed to the plugin
- **Secure Config**: Sensitive configuration (encrypted in Dataverse)

### Service Endpoints

Service Endpoints allow Dataverse to call external systems when events occur. Supported types:

- **REST**: HTTP POST to a custom endpoint
- **Webhook**: Secure webhook with authentication
- **Service Bus**: Azure Service Bus (One Way, Queue, Topic)
- **Event Hub**: Azure Event Hub
- **Event Grid**: Azure Event Grid

### Plug-in Packages

Choose **Register New Package** to upload a `.nupkg`. Registration works like the XrmToolBox Plugin Registration tool. Pick an unmanaged solution; none is selected until you choose one, and the Default Solution isn't offered. The package's name and unique name are both the solution publisher's prefix, an underscore, and the `<id>` from the package's `.nuspec`, dots included. For example, prefix `cust` and id `Contoso.Plugins` give `cust_Contoso.Plugins`. Dataverse rejects a name without the prefix (0x80040265). The prefix is always added. If the id already starts with it, the dialog warns that the name would be `cust_cust_...` and asks you to keep that name or rename it. **Close & Rename** closes the dialog so you can remove the prefix from `<PackageId>` in the plug-in project, rebuild, and upload the package again. The version is read from the `.nuspec`. The package is created with the solution's `solutionid`. Tick **Add to solution** to also add it to that solution as a component. **Update** uploads only the new `.nupkg` content.

### Managed Identities

A managed identity lets a plug-in get tokens for Azure resources (Key Vault, Storage, your own APIs) through `IManagedIdentityService`, with no secrets to store. Select an assembly or package and choose **Managed Identity** to link an identity, or to create, edit or delete one.

- The option only appears when the environment has the `managedidentity` table.
- An assembly that is part of a plug-in package uses the package's identity, so the identity is set on the package.
- The assembly or package must be **signed with a certificate**; a strong name alone isn't enough. Dataverse refuses the link otherwise.
- The app registration or user-assigned managed identity in Entra ID needs a **federated credential** for each environment, because the credential subject contains the environment ID. Use a separate app registration per environment.
- New identities use **version 2**, which Microsoft recommends. Editing an identity can upgrade its version but not downgrade it.

See [Set up managed identity for Dataverse plug-ins](https://learn.microsoft.com/power-platform/admin/set-up-managed-identity).

### Custom APIs

A Custom API defines your own Dataverse message, with request parameters and response properties, and optionally a plug-in type that runs it. Choose **View → Custom APIs** to list every API with its request parameters and response properties beneath it. Expanding an API also lists the steps registered on its message. Choose **Register → New Custom API** to create one, or select an API, parameter or property and choose **Update** or **Unregister**.

- The view and the menu option only appear when the environment has the `customapi` table. If the check fails for another reason (sign-in, network), the view stays and loading the APIs shows the error.
- A new API goes into the unmanaged solution you choose, or one you create from the dialog with **New solution…**. Its unique name must start with that solution's publisher prefix, which the dialog fills in for you. The API and its parameters and properties are created in one request, then each is added to the solution.
- Managed APIs, including Microsoft's own, are hidden at first. Tick **Managed** in the toolbar to show them; the count shows how many there are.
- Request parameters and response properties are edited in the same dialog as the API. When you add some, the dialog lists the unmanaged solutions the API is in; the new ones join the solutions you leave ticked (all of them by default).
- Table and Execute privilege fields suggest the tables and privileges in the environment. A name that doesn't exist there is flagged and can't be saved, so typos are caught before Dataverse or a caller hits them.
- Dataverse fixes some fields at creation: the unique name, binding type, bound table, allowed step type, Is Function and Enabled for Workflow of the API, and the unique name, type, table and Is Optional of a parameter or property. These are read-only when editing. To change one, delete the record and create it again.
- **Enabled for Workflow** offers the API as a step in classic workflows. It can only be set when creating the API. Such an API can't be a function, and its parameters can't be Entity, EntityCollection or StringArray, or EntityReference unless the API is entity-bound.
- A managed API that doesn't allow customization keeps its existing fields, and new request parameters added to it must be optional. Managed APIs, parameters and properties can't be deleted here; remove them through their managed solution.
- Each change in an edit is saved on its own. Changes and additions are saved first and removed parameters and properties are deleted last, so a failed save never leaves the API with fewer parameters than before. The exception is a removed parameter or property whose unique name a new one reuses: it is deleted just before its replacement is created. If a change fails, the API is reloaded, so check what was saved before trying again.
- An API can't be deleted while steps are registered on its message. Delete those steps first. The step Dataverse creates from the API's plug-in type doesn't count.
- Linking a plug-in type makes Dataverse create a Main Operation step for it. That step is kept with the API, so it is shown read-only, without Enable, Disable or Unregister, and Enable All / Disable All skip it. Change it by editing the API.
- To run code when the API is called, link a plug-in type, or register a step on the API's message from a plug-in type like any other message. Messages of private APIs are listed too. The step dialogs follow the API's **Allowed Custom Processing Step Type**: with None no step can be registered, and with Async Only the step is fixed to asynchronous Post-Operation.
- Message, Primary Entity and Plug-in Type are searchable: type part of a name, then pick with the mouse, Enter or Tab. Custom API messages are marked **Custom API**, and plug-in types show their assembly and version.

See [Custom API tables](https://learn.microsoft.com/power-apps/developer/data-platform/custom-api-tables).

## Technical Stack

- **React 18** with TypeScript
- **Vite** for fast development and optimized production builds
- **Fluent UI React Components** for modern UI
- **PPTB API** for all Dataverse operations
- **@pptb/types** - PPTB type definitions

## Troubleshooting

### Assembly Upload Fails

**Issue**: Cannot upload or register plugin assembly

**Solution**:

- Verify .dll file is built against the correct Dataverse SDK version
- Check that you have appropriate Dataverse permissions
- Ensure assembly implements IPlugin correctly
- Try uploading a smaller/simpler assembly first

### Step Registration Issues

**Issue**: Cannot register SDK Message Processing Step

**Solution**:

- Verify plugin assembly is registered first
- Check that entity and message are valid
- Ensure you have permissions on the plugin table
- Verify stage selection (Pre vs Post operation)

### Service Endpoint Issues

**Issue**: Cannot register or test service endpoint

**Solution**:

- Verify endpoint URL is accessible and valid
- Check authentication credentials are correct
- Test endpoint availability manually first
- Review webhook logs for failed deliveries

### Permission Issues

**Issue**: Operations fail with permission error

**Solution**:

- Verify you have system administrator or plugin registration admin role
- Check connection context is correct
- Ensure target organization is accessible
- Verify solution context is correct

## Best Practices

1. **Version Control**: Maintain version numbers for plugin assemblies
2. **Test Environments**: Always test plugins thoroughly before production
3. **Configuration**: Use Secure Config for sensitive data (API keys, passwords)
4. **Error Handling**: Implement comprehensive error handling in plugins
5. **Logging**: Use plugin trace logs for debugging
6. **Step Order**: Configure step execution order carefully
7. **Filtering**: Use step filtering to optimize performance

## Contributing

Contributions are welcome! When contributing:

1. Maintain PPTB integration patterns
2. Keep webview bundle browser-only (no Node.js dependencies)
3. Test in Power Platform ToolBox
4. Update documentation as needed
5. Follow existing code style

## License

This project is licensed under the GPL-2.0 License - see the [LICENSE](../../LICENSE) file for details.

## Support

- **Issues**: [GitHub Issues](https://github.com/Power-Maverick/PPTB-Tools/issues)
- **Discussions**: [GitHub Discussions](https://github.com/Power-Maverick/PPTB-Tools/discussions)

## Dataverse Entities Used

| Entity                                 | Purpose                                                  |
| -------------------------------------- | -------------------------------------------------------- |
| `pluginassembly`                       | Stores compiled assembly metadata and content            |
| `plugintype`                           | Stores plugin class information within an assembly       |
| `sdkmessageprocessingstep`             | Stores step configuration (message, entity, stage, mode) |
| `sdkmessageprocessingstepimage`        | Stores pre/post entity images for steps                  |
| `sdkmessage`                           | SDK messages (Create, Update, Delete, etc.)              |
| `sdkmessagefilter`                     | Entity-specific filters for messages                     |
| `serviceendpoint`                      | Stores webhook and Service Bus endpoint configuration    |
| `managedidentity`                      | Identity that plug-in assemblies and packages use for Azure tokens |
| `sdkmessageprocessingstepsecureconfig` | Stores secure configuration strings for steps            |

## Reference

- [Microsoft Plugin Registration Tool Docs](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/register-plug-in#about-the-plug-in-registration-tool)
- [PPTB Types Package](https://www.npmjs.com/package/@pptb/types)
