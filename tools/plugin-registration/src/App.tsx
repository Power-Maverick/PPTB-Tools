import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AssemblyDetails } from "./components/AssemblyDetails";
import { BottomGrid } from "./components/BottomGrid";
import { CustomApiDetails } from "./components/CustomApiDetails";
import { ImageDetails } from "./components/ImageDetails";
import { ManagedIdentityDialog } from "./components/ManagedIdentityDialog";
import { PackageDetails } from "./components/PackageDetails";
import { PluginTree } from "./components/PluginTree";
import { PluginTypeDetails } from "./components/PluginTypeDetails";
import { RegisterAssemblyDialog } from "./components/RegisterAssemblyDialog";
import { RegisterCustomApiDialog } from "./components/RegisterCustomApiDialog";
import { RegisterEndpointStepDialog } from "./components/RegisterEndpointStepDialog";
import { RegisterImageDialog } from "./components/RegisterImageDialog";
import { RegisterPackageDialog } from "./components/RegisterPackageDialog";
import { RegisterServiceEndpointDialog } from "./components/RegisterServiceEndpointDialog";
import { RegisterStepDialog } from "./components/RegisterStepDialog";
import { ServiceEndpointDetails } from "./components/ServiceEndpointDetails";
import { StepDetails } from "./components/StepDetails";
import type { CustomApi, CustomApiField, PluginAssembly, PluginPackage, PluginType, ProcessingStep, ServiceEndpoint, StepImage, TreeNode } from "./models/interfaces";
import { isMainOperationStep } from "./models/interfaces";
import { REQUEST_TABLE, RESPONSE_TABLE } from "./utils/customApiRules";
import { CustomApiCreatedError, customApiStepsBlockDelete, DataverseClient, PackageCreatedError, stepsBlockingCustomApiDelete } from "./utils/DataverseClient";
import type { CreatePackageInput } from "./utils/DataverseClient";

type ViewMode = 'assemblies' | 'packages' | 'customapis';

const VIEW_LABELS: Record<ViewMode, string> = { assemblies: 'Assemblies', packages: 'Packages', customapis: 'Custom APIs' };

/**
 * Tree nodes for the Custom APIs view: each API with its request parameters, response properties and,
 * once loaded, the steps registered on its message with their images.
 */
function buildCustomApiNodes(
    customApis: CustomApi[],
    expandedIds: Set<string>,
    customApiSteps: Map<string, ProcessingStep[]> = new Map(),
    images: Map<string, StepImage[]> = new Map(),
): TreeNode[] {
    return customApis.map((api) => ({
        id: api.customapiid,
        type: "customapi" as const,
        name: api.uniquename,
        data: api,
        children: [
            ...api.requestParameters.map((p) => ({ id: p.id, type: "customapi-requestparameter" as const, name: p.uniquename, data: p })),
            ...api.responseProperties.map((p) => ({ id: p.id, type: "customapi-responseproperty" as const, name: p.uniquename, data: p })),
            ...(customApiSteps.get(api.customapiid.toLowerCase()) ?? []).map((step) => ({
                id: step.sdkmessageprocessingstepid,
                type: "step" as const,
                name: step.name,
                data: step,
                children: (images.get(step.sdkmessageprocessingstepid) ?? []).map((img) => ({
                    id: img.sdkmessageprocessingstepimageid,
                    type: "image" as const,
                    name: img.name,
                    data: img,
                })),
                isExpanded: expandedIds.has(step.sdkmessageprocessingstepid),
                childrenLoaded: images.has(step.sdkmessageprocessingstepid),
            })),
        ],
        isExpanded: expandedIds.has(api.customapiid),
        childrenLoaded: true,
    }));
}

const client = new DataverseClient();

function buildTreeNodes(
    assemblies: PluginAssembly[],
    packages: PluginPackage[],
    pluginTypes: Map<string, PluginType[]>,
    steps: Map<string, ProcessingStep[]>,
    images: Map<string, StepImage[]>,
    expandedIds: Set<string>,
    serviceEndpoints: ServiceEndpoint[],
    endpointSteps: Map<string, ProcessingStep[]>,
    showPlugins: boolean,
    showEndpoints: boolean,
    viewMode: ViewMode,
    customApis: CustomApi[],
    customApiSteps: Map<string, ProcessingStep[]>,
): TreeNode[] {
    if (viewMode === 'customapis') return buildCustomApiNodes(customApis, expandedIds, customApiSteps, images);

    // Inner helper: build a single assembly node (recursive into types/steps/images)
    const buildAssemblyNode = (asm: PluginAssembly): TreeNode => {
        const types = pluginTypes.get(asm.pluginassemblyid) ?? [];
        const typeNodes: TreeNode[] = types.map((pt) => {
            const ptSteps = steps.get(pt.plugintypeid) ?? [];
            const stepNodes: TreeNode[] = ptSteps.map((step) => {
                const stepImages = images.get(step.sdkmessageprocessingstepid) ?? [];
                const imageNodes: TreeNode[] = stepImages.map((img) => ({
                    id: img.sdkmessageprocessingstepimageid,
                    type: "image" as const,
                    name: img.name,
                    data: img,
                }));
                return {
                    id: step.sdkmessageprocessingstepid,
                    type: "step" as const,
                    name: step.name,
                    data: step,
                    children: imageNodes,
                    isExpanded: expandedIds.has(step.sdkmessageprocessingstepid),
                    childrenLoaded: images.has(step.sdkmessageprocessingstepid),
                };
            });
            return {
                id: pt.plugintypeid,
                type: "plugintype" as const,
                name: pt.typename,
                data: pt,
                children: stepNodes,
                isExpanded: expandedIds.has(pt.plugintypeid),
                isWorkflowActivity: pt.isworkflowactivity,
                childrenLoaded: steps.has(pt.plugintypeid),
            };
        });
        return {
            id: asm.pluginassemblyid,
            type: "assembly" as const,
            name: asm.name,
            data: asm,
            children: typeNodes,
            isExpanded: expandedIds.has(asm.pluginassemblyid),
            childrenLoaded: pluginTypes.has(asm.pluginassemblyid),
        };
    };

    // Group packaged assemblies by package ID
    const assemblyByPackageId = new Map<string, PluginAssembly[]>();
    for (const asm of assemblies.filter((a) => !!a._packageid_value)) {
        const pkgId = asm._packageid_value!;
        if (!assemblyByPackageId.has(pkgId)) assemblyByPackageId.set(pkgId, []);
        assemblyByPackageId.get(pkgId)!.push(asm);
    }

    // Package nodes (each contains its associated assembly nodes as children)
    const packageNodes: TreeNode[] = packages.map((pkg) => {
        const pkgAssemblies = assemblyByPackageId.get(pkg.pluginpackageid) ?? [];
        return {
            id: pkg.pluginpackageid,
            type: "package" as const,
            name: pkg.name,
            data: pkg,
            children: pkgAssemblies.map(buildAssemblyNode),
            isExpanded: expandedIds.has(pkg.pluginpackageid),
            childrenLoaded: true,
        };
    });

    const endpointNodes: TreeNode[] = serviceEndpoints.map((ep) => {
        const epSteps = endpointSteps.get(ep.serviceendpointid) ?? [];
        const stepNodes: TreeNode[] = epSteps.map((step) => {
            const stepImages = images.get(step.sdkmessageprocessingstepid) ?? [];
            const imageNodes: TreeNode[] = stepImages.map((img) => ({
                id: img.sdkmessageprocessingstepimageid,
                type: "image" as const,
                name: img.name,
                data: img,
            }));
            return {
                id: step.sdkmessageprocessingstepid,
                type: "step" as const,
                name: step.name,
                data: step,
                children: imageNodes,
                isExpanded: expandedIds.has(step.sdkmessageprocessingstepid),
                childrenLoaded: images.has(step.sdkmessageprocessingstepid),
            };
        });
        return {
            id: ep.serviceendpointid,
            type: "serviceendpoint" as const,
            name: ep.name,
            data: ep,
            children: stepNodes,
            isExpanded: expandedIds.has(ep.serviceendpointid),
            childrenLoaded: endpointSteps.has(ep.serviceendpointid),
            isWebhook: ep.contract === 8,
        };
    });

    const result: TreeNode[] = [];
    if (showPlugins) {
        if (viewMode === 'packages') {
            result.push(...packageNodes);
        } else {
            // Assemblies view: flat list of all assemblies regardless of package association
            result.push(...assemblies.map(buildAssemblyNode));
        }
    }
    if (showEndpoints && viewMode === 'assemblies') result.push(...endpointNodes);
    return result;
}

/** Filter tree nodes for search. Images are excluded from matching but shown as children of matched steps. */
function filterTreeForSearch(nodes: TreeNode[], lowerTerm: string): TreeNode[] {
    if (!lowerTerm) return nodes;
    return nodes.flatMap((node) => {
        const nameMatch = node.type !== "image" && node.name.toLowerCase().includes(lowerTerm);
        if (nameMatch) {
            // Show this node (expanded) with all original children
            return [{ ...node, isExpanded: !!(node.children && node.children.length > 0) }];
        }
        if (node.type !== "image" && node.children) {
            const filteredChildren = filterTreeForSearch(node.children, lowerTerm);
            if (filteredChildren.length > 0) {
                return [{ ...node, children: filteredChildren, isExpanded: true }];
            }
        }
        return [];
    });
}

export default function App() {
    const [isPPTB, setIsPPTB] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // Data maps
    const [assemblies, setAssemblies] = useState<PluginAssembly[]>([]);
    const [packages, setPackages] = useState<PluginPackage[]>([]);
    const [pluginTypes, setPluginTypes] = useState<Map<string, PluginType[]>>(new Map());
    const [steps, setSteps] = useState<Map<string, ProcessingStep[]>>(new Map());
    const [images, setImages] = useState<Map<string, StepImage[]>>(new Map());
    const [serviceEndpoints, setServiceEndpoints] = useState<ServiceEndpoint[]>([]);
    // Managed identities: only shown when the environment has the managedidentity table
    const [managedIdentitySupported, setManagedIdentitySupported] = useState(false);
    const [managedIdentityNames, setManagedIdentityNames] = useState<Map<string, string>>(new Map());
    const [endpointSteps, setEndpointSteps] = useState<Map<string, ProcessingStep[]>>(new Map());
    // Custom APIs: only offered when the environment has the customapi table
    const [customApiSupported, setCustomApiSupported] = useState(false);
    const [customApis, setCustomApis] = useState<CustomApi[]>([]);
    // Steps on each Custom API's message, keyed by lowercase API id; loaded when the API is expanded
    const [customApiSteps, setCustomApiSteps] = useState<Map<string, ProcessingStep[]>>(new Map());
    const [pluginTypeNames, setPluginTypeNames] = useState<Map<string, string>>(new Map());

    // Tree state
    const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
    const [selectedNode, setSelectedNode] = useState<TreeNode | null>(null);

    // Search
    const [searchTerm, setSearchTerm] = useState("");

    // Filter toggles
    const [showPlugins, setShowPlugins] = useState(true);
    const [showEndpoints, setShowEndpoints] = useState(true);
    // First-party APIs are managed and swamp the Custom APIs view, so it starts with only unmanaged ones.
    const [showManagedCustomApis, setShowManagedCustomApis] = useState(false);

    // Bulk enable/disable in progress
    const [bulkToggling, setBulkToggling] = useState(false);

    // View mode: 'assemblies' (default, flat list) | 'packages' (grouped under package nodes)
    const [viewMode, setViewMode] = useState<ViewMode>('assemblies');

    // Register dropdown
    const [showRegisterDropdown, setShowRegisterDropdown] = useState(false);
    const [showViewDropdown, setShowViewDropdown] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const viewDropdownRef = useRef<HTMLDivElement>(null);

    // Dialog state
    const [showRegisterAssembly, setShowRegisterAssembly] = useState(false);
    const [showUpdateAssembly, setShowUpdateAssembly] = useState(false);
    const [showRegisterPackage, setShowRegisterPackage] = useState(false);
    const [showUpdatePackage, setShowUpdatePackage] = useState(false);
    const [showRegisterStep, setShowRegisterStep] = useState(false);
    const [showUpdateStep, setShowUpdateStep] = useState(false);
    const [showRegisterImage, setShowRegisterImage] = useState(false);
    const [showUpdateImage, setShowUpdateImage] = useState(false);
    const [showRegisterWebhook, setShowRegisterWebhook] = useState(false);
    const [showRegisterServiceEndpoint, setShowRegisterServiceEndpoint] = useState(false);
    const [showUpdateEndpoint, setShowUpdateEndpoint] = useState(false);
    const [showRegisterEndpointStep, setShowRegisterEndpointStep] = useState(false);
    const [showUpdateEndpointStep, setShowUpdateEndpointStep] = useState(false);
    const [showManagedIdentity, setShowManagedIdentity] = useState(false);
    const [showRegisterCustomApi, setShowRegisterCustomApi] = useState(false);
    const [showUpdateCustomApi, setShowUpdateCustomApi] = useState(false);

    // Close dropdowns when clicking outside
    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setShowRegisterDropdown(false);
            }
            if (viewDropdownRef.current && !viewDropdownRef.current.contains(e.target as Node)) {
                setShowViewDropdown(false);
            }
        };
        document.addEventListener("mousedown", handleClick);
        return () => document.removeEventListener("mousedown", handleClick);
    }, []);

    // Environment check
    useEffect(() => {
        if (window.toolboxAPI) {
            setIsPPTB(true);
        } else {
            setError("This tool requires Power Platform Toolbox (PPTB).");
        }
        setLoading(false);
    }, []);

    const loadAll = useCallback(async () => {
        setLoading(true);
        setError("");
        // Reset all state upfront so the tree clears immediately
        setAssemblies([]);
        setPackages([]);
        setServiceEndpoints([]);
        setPluginTypes(new Map());
        setSteps(new Map());
        setImages(new Map());
        setEndpointSteps(new Map());
        setSelectedNode(null);
        setExpandedIds(new Set());
        // The managed identity lookup only exists where the managedidentity table does, so check first
        const [miSupported, apiSupported] = await Promise.all([client.isManagedIdentitySupported(), client.isCustomApiSupported()]);
        setManagedIdentitySupported(miSupported);
        setManagedIdentityNames(new Map());
        setCustomApiSupported(apiSupported);
        setCustomApis([]);
        setCustomApiSteps(new Map());
        if (!apiSupported) setViewMode((v) => (v === 'customapis' ? 'assemblies' : v));
        // Fetch independently — one failure must not block the other
        const [assembliesResult, endpointsResult, packagesResult, identityNamesResult, customApisResult, pluginTypeNamesResult] = await Promise.allSettled([
            client.fetchAssemblies(miSupported),
            client.fetchServiceEndpoints(),
            client.fetchPackages(miSupported),
            miSupported ? client.fetchManagedIdentityNames() : Promise.resolve(new Map<string, string>()),
            apiSupported ? client.fetchCustomApis() : Promise.resolve([] as CustomApi[]),
            apiSupported ? client.fetchCustomApiPluginTypes() : Promise.resolve([]),
        ]);
        // Without names the details pane shows the plug-in type's id; never keep another environment's names.
        setPluginTypeNames(pluginTypeNamesResult.status === "fulfilled"
            ? new Map(pluginTypeNamesResult.value.map((t) => [t.plugintypeid.toLowerCase(), t.typename]))
            : new Map());
        if (identityNamesResult.status === "fulfilled") {
            setManagedIdentityNames(identityNamesResult.value);
        }
        if (assembliesResult.status === "fulfilled") {
            setAssemblies(assembliesResult.value);
        } else {
            const msg = assembliesResult.reason instanceof Error ? assembliesResult.reason.message : String(assembliesResult.reason);
            setError(msg);
        }
        if (endpointsResult.status === "fulfilled") {
            setServiceEndpoints(endpointsResult.value);
        } else {
            const msg = endpointsResult.reason instanceof Error ? endpointsResult.reason.message : String(endpointsResult.reason);
            setError((prev) => (prev ? `${prev}\n${msg}` : msg));
        }
        if (packagesResult.status === "fulfilled") {
            setPackages(packagesResult.value);
        } else {
            const msg = packagesResult.reason instanceof Error ? packagesResult.reason.message : String(packagesResult.reason);
            setError((prev) => (prev ? `${prev}\n${msg}` : msg));
        }
        if (customApisResult.status === "fulfilled") {
            setCustomApis(customApisResult.value);
        } else {
            const msg = customApisResult.reason instanceof Error ? customApisResult.reason.message : String(customApisResult.reason);
            setError((prev) => (prev ? `${prev}\n${msg}` : msg));
        }
        setLoading(false);
    }, []);

    useEffect(() => {
        if (isPPTB) {
            void loadAll();
        }
    }, [isPPTB, loadAll]);

    // Load children data when a node is selected (for bottom grid)
    const handleSelectNode = useCallback(
        async (node: TreeNode) => {
            setSelectedNode(node);
            const loadErr = (err: unknown) => {
                const msg = err instanceof Error ? err.message : String(err);
                if (window.toolboxAPI) {
                    void window.toolboxAPI.utils.showNotification({ title: "Error", body: msg, type: "error" });
                }
            };
            if (node.type === "assembly") {
                const asmId = node.id;
                if (!pluginTypes.has(asmId)) {
                    try {
                        const types = await client.fetchPluginTypes(asmId);
                        setPluginTypes((prev: Map<string, PluginType[]>) => new Map(prev).set(asmId, types));
                    } catch (err) {
                        loadErr(err);
                    }
                }
            } else if (node.type === "plugintype") {
                const ptId = node.id;
                if (!steps.has(ptId)) {
                    try {
                        const s = await client.fetchSteps(ptId);
                        setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(ptId, s));
                    } catch (err) {
                        loadErr(err);
                    }
                }
            } else if (node.type === "step") {
                const stepId = node.id;
                if (!images.has(stepId)) {
                    try {
                        const imgs = await client.fetchImages(stepId);
                        setImages((prev: Map<string, StepImage[]>) => new Map(prev).set(stepId, imgs));
                    } catch (err) {
                        loadErr(err);
                    }
                }
            } else if (node.type === "serviceendpoint") {
                const epId = node.id;
                if (!endpointSteps.has(epId)) {
                    try {
                        const s = await client.fetchStepsForEndpoint(epId);
                        setEndpointSteps((prev) => new Map(prev).set(epId, s));
                    } catch (err) {
                        loadErr(err);
                    }
                }
            }
            // 'package' nodes: assemblies are already loaded — no async fetch needed
        },
        [pluginTypes, steps, images, endpointSteps],
    );

    const handleToggleExpand = useCallback(
        async (nodeId: string) => {
            setExpandedIds((prev: Set<string>) => {
                const next = new Set(prev);
                if (next.has(nodeId)) {
                    next.delete(nodeId);
                } else {
                    next.add(nodeId);
                }
                return next;
            });

            // Lazy-load children on expand
            const asm = assemblies.find((a: PluginAssembly) => a.pluginassemblyid === nodeId);
            if (asm && !pluginTypes.has(nodeId)) {
                try {
                    const types = await client.fetchPluginTypes(nodeId);
                    setPluginTypes((prev: Map<string, PluginType[]>) => new Map(prev).set(nodeId, types));
                } catch (err) {
                    console.error(err);
                }
            }
            const ep = serviceEndpoints.find((e) => e.serviceendpointid === nodeId);
            if (ep && !endpointSteps.has(nodeId)) {
                try {
                    const s = await client.fetchStepsForEndpoint(nodeId);
                    setEndpointSteps((prev) => new Map(prev).set(nodeId, s));
                } catch (err) {
                    console.error(err);
                }
            }
            for (const [, pts] of pluginTypes) {
                const pt = pts.find((p: PluginType) => p.plugintypeid === nodeId);
                if (pt && !steps.has(nodeId)) {
                    try {
                        const s = await client.fetchSteps(nodeId);
                        setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(nodeId, s));
                    } catch (err) {
                        console.error(err);
                    }
                    break;
                }
            }
            // A step can be listed under its plug-in type or endpoint and under a Custom API; load its images once.
            const isStep = [...steps.values(), ...endpointSteps.values(), ...customApiSteps.values()]
                .some((ss) => ss.some((st: ProcessingStep) => st.sdkmessageprocessingstepid === nodeId));
            if (isStep && !images.has(nodeId)) {
                try {
                    const imgs = await client.fetchImages(nodeId);
                    setImages((prev: Map<string, StepImage[]>) => new Map(prev).set(nodeId, imgs));
                } catch (err) {
                    console.error(err);
                }
            }
        },
        [assemblies, pluginTypes, steps, images, serviceEndpoints, endpointSteps, customApiSteps],
    );

    const notify = (message: string, type: "success" | "error" = "success") => {
        if (window.toolboxAPI) {
            void window.toolboxAPI.utils.showNotification({ title: type === "success" ? "Success" : "Error", body: message, type });
        }
    };

    // ── Assembly actions ──
    const handleRegisterAssembly = async (content: string, name: string, isolationMode: number, description: string, packageId?: string) => {
        try {
            const newId = await client.registerAssembly(content, name, isolationMode, description, packageId);
            notify("Assembly registered successfully.");
            setShowRegisterAssembly(false);

            // Verify plugin types were discovered by the server
            const types = await client.fetchPluginTypes(newId);
            if (types.length === 0) {
                notify(
                    "Assembly registered but no plugin types were found. Ensure the DLL contains public classes implementing IPlugin or CodeActivity.",
                    "error",
                );
            } else {
                notify(`Assembly registered with ${types.length} plugin type(s).`);
            }

            // Refresh the full tree, then pre-populate the new assembly's types and auto-expand it
            await loadAll();
            setPluginTypes(new Map<string, PluginType[]>([[newId, types]]));
            setExpandedIds(new Set([newId]));
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err; // re-throw so dialog can show inline error
        }
    };

    const handleUpdateAssembly = async (content: string, _name: string, _isolationMode: number, description: string, packageId?: string) => {
        if (selectedNode?.type !== "assembly") return;
        const asm = selectedNode.data as PluginAssembly;
        try {
            await client.updateAssembly(asm.pluginassemblyid, description, content, packageId);
            notify("Assembly updated.");
            setShowUpdateAssembly(false);

            if (content) {
                const types = await client.fetchPluginTypes(asm.pluginassemblyid);
                if (types.length === 0) {
                    notify(
                        "Assembly updated but no plugin types were found. The DLL may not contain valid plugin classes.",
                        "error",
                    );
                } else {
                    notify(`Assembly updated with ${types.length} plugin type(s).`);
                }
            } else {
                notify("Assembly updated.");
            }

            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err;
        }
    };

    const handleSaveAssemblyDescription = async (description: string) => {
        if (selectedNode?.type !== "assembly") return;
        const asm = selectedNode.data as PluginAssembly;
        try {
            await client.updateAssembly(asm.pluginassemblyid, description);
            notify("Assembly description saved.");
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const handleUnregisterAssembly = async () => {
        if (selectedNode?.type !== "assembly") return;
        const asm = selectedNode.data as PluginAssembly;
        if (!window.confirm(`Unregister assembly "${asm.name}"? This will remove all associated plugin types, steps, and images.`)) return;
        try {
            await client.deleteAssembly(asm.pluginassemblyid);
            notify("Assembly unregistered.");
            setSelectedNode(null);
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    // ── Plugin Package actions ──
    const handleCreatePackage = async (input: CreatePackageInput) => {
        try {
            await client.createPackage(input);
            notify("Package registered successfully.");
            setShowRegisterPackage(false);
            void loadAll();
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            notify(message, "error");
            // The package exists even though adding it to the solution failed, so don't offer to create it again.
            if (err instanceof PackageCreatedError) {
                setShowRegisterPackage(false);
                void loadAll();
                return;
            }
            throw err;
        }
    };

    const handleUpdatePackage = async (content: string) => {
        if (selectedNode?.type !== "package") return;
        const pkg = selectedNode.data as PluginPackage;
        try {
            await client.updatePackage(pkg.pluginpackageid, content);
            notify("Package updated.");
            setShowUpdatePackage(false);
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err;
        }
    };

    const handleDeletePackage = async () => {
        if (selectedNode?.type !== "package") return;
        const pkg = selectedNode.data as PluginPackage;
        if (pkg.ismanaged) {
            notify("This package is part of a managed solution and cannot be deleted.", "error");
            return;
        }
        if (!window.confirm(`Delete package "${pkg.name}"?\nThis will NOT delete associated assemblies — they will become standalone.`)) return;
        try {
            await client.deletePackage(pkg.pluginpackageid);
            notify("Package deleted.");
            setSelectedNode(null);
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    // ── Step actions ──
    const getSelectedPluginType = (): PluginType | null => {
        if (selectedNode?.type === "plugintype") return selectedNode.data as PluginType;
        return null;
    };

    const handleRegisterStep = async (stepData: Partial<ProcessingStep> & { messageId: string; filterId?: string; pluginTypeId: string; configuration?: string; secureconfig?: string; supporteddeployment?: number }) => {
        try {
            // If secureconfig provided, create the secure config record first and bind it
            const stepPayload: typeof stepData & { secureconfigid?: string } = { ...stepData };
            let createdScId: string | undefined;
            if (stepData.secureconfig) {
                createdScId = await client.createSecureConfig(stepData.secureconfig);
                stepPayload.secureconfigid = createdScId;
            }
            try {
                await client.registerStep(stepPayload);
            } catch (registerErr) {
                // Clean up orphaned secure config record if step creation failed
                if (createdScId) await client.deleteSecureConfig(createdScId).catch(() => undefined);
                throw registerErr;
            }
            notify("Step registered successfully.");
            setShowRegisterStep(false);
            const ptId = stepData.pluginTypeId;
            const s = await client.fetchSteps(ptId);
            setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(ptId, s));
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err; // re-throw so dialog can show inline error
        }
    };

    const handleUpdateStep = async (stepData: Partial<ProcessingStep> & { messageId: string; filterId?: string; pluginTypeId: string; configuration?: string; secureconfig?: string; supporteddeployment?: number }) => {
        if (selectedNode?.type !== "step") return;
        const step = selectedNode.data as ProcessingStep;
        try {
            // Handle secure config changes
            const stepPayload: typeof stepData & { secureconfigid?: string } = { ...stepData };
            let createdScId: string | undefined;
            if (stepData.secureconfig) {
                if (step.secureconfigid) {
                    await client.updateSecureConfig(step.secureconfigid, stepData.secureconfig);
                } else {
                    createdScId = await client.createSecureConfig(stepData.secureconfig);
                    stepPayload.secureconfigid = createdScId;
                }
            }
            try {
                await client.updateStep(step.sdkmessageprocessingstepid, stepPayload);
            } catch (updateErr) {
                // Clean up orphaned secure config record if step update failed
                if (createdScId) await client.deleteSecureConfig(createdScId).catch(() => undefined);
                throw updateErr;
            }
            notify("Step updated.");
            setShowUpdateStep(false);
            const ptId = step.plugintypeid ?? stepData.pluginTypeId;
            if (ptId) {
                const s = await client.fetchSteps(ptId);
                setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(ptId, s));
                const updated = s.find((st) => st.sdkmessageprocessingstepid === step.sdkmessageprocessingstepid);
                if (updated) setSelectedNode((prev) => prev ? { ...prev, data: updated } : prev);
            }
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err; // re-throw so dialog can show inline error
        }
    };

    const handleSaveStepDescription = async (description: string) => {
        if (selectedNode?.type !== "step") return;
        const step = selectedNode.data as ProcessingStep;
        try {
            await client.updateStep(step.sdkmessageprocessingstepid, { description });
            notify("Step description saved.");
            const ptId = step.plugintypeid;
            if (ptId) {
                const s = await client.fetchSteps(ptId);
                setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(ptId, s));
                const updated = s.find((st) => st.sdkmessageprocessingstepid === step.sdkmessageprocessingstepid);
                if (updated) setSelectedNode((prev) => prev ? { ...prev, data: updated } : prev);
            } else if (step.serviceendpointid) {
                const s = await client.fetchStepsForEndpoint(step.serviceendpointid);
                setEndpointSteps((prev) => new Map(prev).set(step.serviceendpointid!, s));
                const updated = s.find((st) => st.sdkmessageprocessingstepid === step.sdkmessageprocessingstepid);
                if (updated) setSelectedNode((prev) => prev ? { ...prev, data: updated } : prev);
            }
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const handleUnregisterStep = async () => {
        if (selectedNode?.type !== "step") return;
        const step = selectedNode.data as ProcessingStep;
        if (isMainOperationStep(step)) return;
        if (!window.confirm(`Unregister step "${step.name}"?`)) return;
        try {
            await client.deleteStep(step.sdkmessageprocessingstepid);
            notify("Step unregistered.");
            setSelectedNode(null);
            const ptId = step.plugintypeid;
            if (ptId) {
                const s = await client.fetchSteps(ptId);
                setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(ptId, s));
            } else if (step.serviceendpointid) {
                const s = await client.fetchStepsForEndpoint(step.serviceendpointid);
                setEndpointSteps((prev) => new Map(prev).set(step.serviceendpointid!, s));
            }
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const handleEnableStep = async () => {
        if (selectedNode?.type !== "step") return;
        const step = selectedNode.data as ProcessingStep;
        if (isMainOperationStep(step)) return;
        try {
            await client.enableStep(step.sdkmessageprocessingstepid);
            notify("Step enabled.");
            const ptId = step.plugintypeid;
            if (ptId) {
                const s = await client.fetchSteps(ptId);
                setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(ptId, s));
                const updated = s.find((st) => st.sdkmessageprocessingstepid === step.sdkmessageprocessingstepid);
                if (updated) setSelectedNode((prev) => prev ? { ...prev, data: updated } : prev);
            } else if (step.serviceendpointid) {
                const s = await client.fetchStepsForEndpoint(step.serviceendpointid);
                setEndpointSteps((prev) => new Map(prev).set(step.serviceendpointid!, s));
                const updated = s.find((st) => st.sdkmessageprocessingstepid === step.sdkmessageprocessingstepid);
                if (updated) setSelectedNode((prev) => prev ? { ...prev, data: updated } : prev);
            }
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const handleDisableStep = async () => {
        if (selectedNode?.type !== "step") return;
        const step = selectedNode.data as ProcessingStep;
        if (isMainOperationStep(step)) return;
        try {
            await client.disableStep(step.sdkmessageprocessingstepid);
            notify("Step disabled.");
            const ptId = step.plugintypeid;
            if (ptId) {
                const s = await client.fetchSteps(ptId);
                setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(ptId, s));
                const updated = s.find((st) => st.sdkmessageprocessingstepid === step.sdkmessageprocessingstepid);
                if (updated) setSelectedNode((prev) => prev ? { ...prev, data: updated } : prev);
            } else if (step.serviceendpointid) {
                const s = await client.fetchStepsForEndpoint(step.serviceendpointid);
                setEndpointSteps((prev) => new Map(prev).set(step.serviceendpointid!, s));
                const updated = s.find((st) => st.sdkmessageprocessingstepid === step.sdkmessageprocessingstepid);
                if (updated) setSelectedNode((prev) => prev ? { ...prev, data: updated } : prev);
            }
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const bulkToggleStepsForPluginType = async (action: "enable" | "disable") => {
        if (selectedNode?.type !== "plugintype") return;
        const pt = selectedNode.data as PluginType;
        const verb = action === "enable" ? "enabled" : "disabled";
        setBulkToggling(true);
        try {
            const cached = steps.get(pt.plugintypeid);
            const ptSteps = cached ?? (await client.fetchSteps(pt.plugintypeid));
            if (!cached) setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(pt.plugintypeid, ptSteps));
            // A Custom API's main operation step stays as Dataverse keeps it.
            const toggled = ptSteps.filter((s) => !isMainOperationStep(s));
            if (toggled.length === 0) { notify("No steps found."); return; }
            const op = (id: string) => (action === "enable" ? client.enableStep(id) : client.disableStep(id));
            const results = await Promise.allSettled(toggled.map((s) => op(s.sdkmessageprocessingstepid)));
            const failed = results.filter((r) => r.status === "rejected").length;
            if (failed > 0) {
                notify(`${toggled.length - failed} step(s) ${verb}. ${failed} failed.`, "error");
            } else {
                notify(`All ${toggled.length} step(s) ${verb}.`);
            }
            const refreshed = await client.fetchSteps(pt.plugintypeid);
            setSteps((prev: Map<string, ProcessingStep[]>) => new Map(prev).set(pt.plugintypeid, refreshed));
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        } finally {
            setBulkToggling(false);
        }
    };

    const handleEnableAllStepsForPluginType = () => bulkToggleStepsForPluginType("enable");
    const handleDisableAllStepsForPluginType = () => bulkToggleStepsForPluginType("disable");

    const bulkToggleStepsForAssembly = async (action: "enable" | "disable") => {
        if (selectedNode?.type !== "assembly") return;
        const asm = selectedNode.data as PluginAssembly;
        const verb = action === "enable" ? "enabled" : "disabled";
        setBulkToggling(true);
        try {
            const cachedTypes = pluginTypes.get(asm.pluginassemblyid);
            const pts = cachedTypes ?? (await client.fetchPluginTypes(asm.pluginassemblyid));
            if (!cachedTypes) setPluginTypes((prev: Map<string, PluginType[]>) => new Map(prev).set(asm.pluginassemblyid, pts));
            if (pts.length === 0) { notify("No plugin types found."); return; }
            const stepsEntries = await Promise.all(
                pts.map(async (pt: PluginType) => {
                    const cached = steps.get(pt.plugintypeid);
                    const ptSteps = cached ?? (await client.fetchSteps(pt.plugintypeid));
                    return { ptId: pt.plugintypeid, ptSteps };
                }),
            );
            setSteps((prev: Map<string, ProcessingStep[]>) => {
                const next = new Map(prev);
                for (const { ptId, ptSteps } of stepsEntries) {
                    if (!prev.has(ptId)) next.set(ptId, ptSteps);
                }
                return next;
            });
            // A Custom API's main operation step stays as Dataverse keeps it.
            const allSteps = stepsEntries.flatMap(({ ptSteps }) => ptSteps).filter((s) => !isMainOperationStep(s));
            if (allSteps.length === 0) { notify("No steps found."); return; }
            const op = (id: string) => (action === "enable" ? client.enableStep(id) : client.disableStep(id));
            const results = await Promise.allSettled(allSteps.map((s) => op(s.sdkmessageprocessingstepid)));
            const failed = results.filter((r) => r.status === "rejected").length;
            if (failed > 0) {
                notify(`${allSteps.length - failed} step(s) ${verb}. ${failed} failed.`, "error");
            } else {
                notify(`All ${allSteps.length} step(s) ${verb}.`);
            }
            const refreshed = await Promise.all(pts.map(async (pt: PluginType) => ({ ptId: pt.plugintypeid, ptSteps: await client.fetchSteps(pt.plugintypeid) })));
            setSteps((prev: Map<string, ProcessingStep[]>) => {
                const next = new Map(prev);
                for (const { ptId, ptSteps } of refreshed) next.set(ptId, ptSteps);
                return next;
            });
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        } finally {
            setBulkToggling(false);
        }
    };

    const handleEnableAllStepsForAssembly = () => bulkToggleStepsForAssembly("enable");
    const handleDisableAllStepsForAssembly = () => bulkToggleStepsForAssembly("disable");

    // ── Service Endpoint actions ──
    const handleRegisterServiceEndpoint = async (data: Partial<ServiceEndpoint>) => {
        try {
            await client.registerServiceEndpoint(data);
            notify("Service endpoint registered successfully.");
            setShowRegisterWebhook(false);
            setShowRegisterServiceEndpoint(false);
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err;
        }
    };

    const handleUpdateServiceEndpoint = async (data: Partial<ServiceEndpoint>) => {
        if (selectedNode?.type !== "serviceendpoint") return;
        const ep = selectedNode.data as ServiceEndpoint;
        try {
            await client.updateServiceEndpoint(ep.serviceendpointid, data);
            notify("Service endpoint updated.");
            setShowUpdateEndpoint(false);
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err;
        }
    };

    const handleSaveEndpointDescription = async (description: string) => {
        if (selectedNode?.type !== "serviceendpoint") return;
        const ep = selectedNode.data as ServiceEndpoint;
        try {
            await client.updateServiceEndpoint(ep.serviceendpointid, { description });
            notify("Description saved.");
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const handleUnregisterServiceEndpoint = async () => {
        if (selectedNode?.type !== "serviceendpoint") return;
        const ep = selectedNode.data as ServiceEndpoint;
        if (!window.confirm(`Unregister "${ep.name}"? This will also remove all associated steps.`)) return;
        try {
            await client.deleteServiceEndpoint(ep.serviceendpointid);
            notify("Service endpoint unregistered.");
            setSelectedNode(null);
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const handleRegisterEndpointStep = async (stepData: {
        name: string;
        description?: string;
        rank?: number;
        mode?: number;
        stage?: number;
        filteringattributes?: string;
        asyncautodelete?: boolean;
        messageId: string;
        filterId?: string;
        endpointId: string;
        configuration?: string;
        supporteddeployment?: number;
    }) => {
        try {
            await client.registerStepForEndpoint(stepData);
            notify("Step registered successfully.");
            setShowRegisterEndpointStep(false);
            const s = await client.fetchStepsForEndpoint(stepData.endpointId);
            setEndpointSteps((prev) => new Map(prev).set(stepData.endpointId, s));
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err;
        }
    };

    const handleUpdateEndpointStep = async (stepData: {
        name: string;
        description?: string;
        rank?: number;
        mode?: number;
        stage?: number;
        filteringattributes?: string;
        asyncautodelete?: boolean;
        messageId: string;
        filterId?: string;
        endpointId: string;
        configuration?: string;
        supporteddeployment?: number;
    }) => {
        if (selectedNode?.type !== "step") return;
        const step = selectedNode.data as ProcessingStep;
        try {
            await client.updateStep(step.sdkmessageprocessingstepid, {
                name: stepData.name,
                description: stepData.description,
                rank: stepData.rank,
                mode: stepData.mode,
                stage: stepData.stage,
                filteringattributes: stepData.filteringattributes,
                asyncautodelete: stepData.asyncautodelete,
                messageId: stepData.messageId,
                filterId: stepData.filterId,
                configuration: stepData.configuration,
                supporteddeployment: stepData.supporteddeployment,
            });
            notify("Step updated.");
            setShowUpdateEndpointStep(false);
            const s = await client.fetchStepsForEndpoint(stepData.endpointId);
            setEndpointSteps((prev) => new Map(prev).set(stepData.endpointId, s));
            const updated = s.find((st) => st.sdkmessageprocessingstepid === step.sdkmessageprocessingstepid);
            if (updated) setSelectedNode((prev) => prev ? { ...prev, data: updated } : prev);
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err;
        }
    };

    // ── Image actions ──
    const handleRegisterImage = async (imageData: Partial<StepImage> & { stepId: string }) => {
        try {
            await client.registerImage(imageData);
            notify("Image registered.");
            setShowRegisterImage(false);
            const imgs = await client.fetchImages(imageData.stepId);
            setImages((prev: Map<string, StepImage[]>) => new Map(prev).set(imageData.stepId, imgs));
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err; // re-throw so dialog can show inline error
        }
    };

    const handleUpdateImage = async (imageData: Partial<StepImage> & { stepId: string }) => {
        if (selectedNode?.type !== "image") return;
        const img = selectedNode.data as StepImage;
        try {
            if (imageData.stepId) {
                imageData.sdkmessageprocessingstepid = imageData.stepId;
            }
            await client.updateImage(img.sdkmessageprocessingstepimageid, imageData);
            notify("Image updated.");
            setShowUpdateImage(false);
            const imgs = await client.fetchImages(imageData.stepId);
            setImages((prev: Map<string, StepImage[]>) => new Map(prev).set(imageData.stepId, imgs));
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err; // re-throw so dialog can show inline error
        }
    };

    const handleSaveImageDescription = async (description: string) => {
        if (selectedNode?.type !== "image") return;
        const img = selectedNode.data as StepImage;
        try {
            await client.updateImage(img.sdkmessageprocessingstepimageid, { description });
            notify("Image description saved.");
            const imgs = await client.fetchImages(img.sdkmessageprocessingstepid);
            setImages((prev: Map<string, StepImage[]>) => new Map(prev).set(img.sdkmessageprocessingstepid, imgs));
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const handleUnregisterImage = async () => {
        if (selectedNode?.type !== "image") return;
        const img = selectedNode.data as StepImage;
        if (!window.confirm(`Unregister image "${img.name}"?`)) return;
        try {
            await client.deleteImage(img.sdkmessageprocessingstepimageid);
            notify("Image unregistered.");
            setSelectedNode(null);
            const imgs = await client.fetchImages(img.sdkmessageprocessingstepid);
            setImages((prev: Map<string, StepImage[]>) => new Map(prev).set(img.sdkmessageprocessingstepid, imgs));
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    // ── Custom API steps ──

    // Every step action refreshes the plug-in type or endpoint step lists. Steps under Custom APIs are a
    // second view of the same records, so drop them then and let the effect below reload what is shown.
    const customApiStepsGeneration = useRef(0);
    const customApiStepsLoading = useRef(new Set<string>());
    useEffect(() => {
        customApiStepsGeneration.current += 1;
        customApiStepsLoading.current.clear();
        setCustomApiSteps(new Map());
    }, [steps, endpointSteps]);

    // Load the steps of each expanded Custom API that has a message, in the Custom APIs view only.
    useEffect(() => {
        if (viewMode !== 'customapis') return;
        const loading = customApiStepsLoading.current;
        const missing = customApis.filter((a) => {
            const id = a.customapiid.toLowerCase();
            return a.sdkmessageid && expandedIds.has(a.customapiid) && !customApiSteps.has(id) && !loading.has(id);
        });
        for (const api of missing) {
            const id = api.customapiid.toLowerCase();
            const generation = customApiStepsGeneration.current;
            loading.add(id);
            void client.fetchStepsForMessage(api.sdkmessageid!)
                .catch((err: unknown) => {
                    if (generation === customApiStepsGeneration.current) notify(err instanceof Error ? err.message : String(err), "error");
                    return [] as ProcessingStep[];
                })
                .then((list) => {
                    // Steps changed while loading: the effect loads this API again with fresh data.
                    if (generation !== customApiStepsGeneration.current) return;
                    loading.delete(id);
                    setCustomApiSteps((prev) => new Map(prev).set(id, list));
                });
        }
        // notify is recreated each render and only shows a toast
    }, [viewMode, customApis, expandedIds, customApiSteps]);

    // ── Custom API actions ──

    /**
     * Reloads the Custom APIs, and the plug-in type names shown for them, and selects the given API,
     * parameter or property with fresh data.
     */
    const refreshCustomApis = async (selectId?: string) => {
        const [apis, types] = await Promise.all([client.fetchCustomApis(), client.fetchCustomApiPluginTypes().catch(() => undefined)]);
        setCustomApis(apis);
        if (types) setPluginTypeNames(new Map(types.map((t) => [t.plugintypeid.toLowerCase(), t.typename])));
        if (!selectId) return;
        const id = selectId.toLowerCase();
        const node = buildCustomApiNodes(apis, new Set())
            .flatMap((n) => [n, ...(n.children ?? [])])
            .find((n) => n.id.toLowerCase() === id);
        setSelectedNode(node ?? null);
        if (node?.type === "customapi") setExpandedIds((prev) => new Set(prev).add(node.id));
    };

    /** Shows or hides managed APIs; hiding them clears a selection that would no longer be in the tree. */
    const toggleManagedCustomApis = (show: boolean) => {
        setShowManagedCustomApis(show);
        if (show || !selectedNode || viewMode !== 'customapis') return;
        const visible = buildCustomApiNodes(customApis.filter((a) => !a.ismanaged), expandedIds, customApiSteps, images);
        const contains = (nodes: TreeNode[]): boolean => nodes.some((n) => n.id === selectedNode.id || contains(n.children ?? []));
        if (!contains(visible)) setSelectedNode(null);
    };

    const handleCreateCustomApi = async (draft: CustomApi, solutionUniqueName?: string) => {
        let newId: string | undefined;
        try {
            newId = await client.createCustomApi(draft, solutionUniqueName ?? "");
            notify(`Custom API ${draft.uniquename} registered.`);
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            // Not created: keep the dialog open with the error. Created but not added to the solution:
            // close it, since saving again would try to create the API a second time.
            if (!(err instanceof CustomApiCreatedError)) throw err;
            newId = err.customApiId;
        }
        setShowRegisterCustomApi(false);
        // Show the new API where it lives, whichever view it was registered from.
        setViewMode('customapis');
        await refreshCustomApis(newId).catch((err: unknown) => notify(err instanceof Error ? err.message : String(err), "error"));
    };

    const handleUpdateCustomApi = async (draft: CustomApi, childSolutions?: string[]) => {
        if (!editedCustomApi) return;
        const selectedId = selectedNode?.id;
        try {
            const changed = await client.updateCustomApi(editedCustomApi, draft, childSolutions);
            notify(changed ? `Custom API ${draft.uniquename} updated.` : "No changes to save.");
            setShowUpdateCustomApi(false);
            if (changed) await refreshCustomApis(selectedId);
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            // Part of the edit may be saved; reload so the next attempt starts from the server's state. Select the
            // API itself, since the edit may have deleted the selected parameter and the dialog needs an API.
            await refreshCustomApis(editedCustomApi.customapiid).catch(() => undefined);
            throw err; // keep the dialog open with the error
        }
    };

    const handleDeleteCustomApi = async () => {
        if (selectedNode?.type !== "customapi") return;
        const api = selectedNode.data as CustomApi;
        if (api.ismanaged) {
            notify("This Custom API is managed. Remove it through its managed solution.", "error");
            return;
        }
        try {
            // Steps on the API's message would go with it, so ask for them to be removed first.
            const steps = stepsBlockingCustomApiDelete(api.sdkmessageid ? await client.fetchStepsForMessage(api.sdkmessageid) : []);
            if (steps.length > 0) {
                notify(`Can't delete Custom API "${api.uniquename}": ${customApiStepsBlockDelete(steps.length)}`, "error");
                return;
            }
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            return;
        }
        if (!window.confirm(`Delete Custom API "${api.uniquename}"?\n\nIts request parameters, response properties and message are deleted with it. No steps are registered on it.`)) return;
        try {
            await client.deleteCustomApi(api);
            notify("Custom API deleted.");
            setSelectedNode(null);
            await refreshCustomApis();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    const handleDeleteCustomApiField = async () => {
        if (selectedNode?.type !== "customapi-requestparameter" && selectedNode?.type !== "customapi-responseproperty") return;
        const field = selectedNode.data as CustomApiField;
        const isRequest = selectedNode.type === "customapi-requestparameter";
        const kind = isRequest ? "request parameter" : "response property";
        if (field.ismanaged) {
            notify(`This ${kind} is managed. Remove it through its managed solution.`, "error");
            return;
        }
        const api = customApis.find((a) => a.customapiid.toLowerCase() === field.customapiid.toLowerCase());
        if (!isRequest && api?.isfunction && api.responseProperties.length <= 1) {
            notify("A function must have at least one response property. Add another before deleting this one.", "error");
            return;
        }
        if (!window.confirm(`Delete ${kind} "${field.uniquename}"? Callers and plug-ins that use it may stop working.`)) return;
        try {
            await client.deleteCustomApiField(isRequest ? REQUEST_TABLE : RESPONSE_TABLE, field);
            notify(`The ${kind} was deleted.`);
            await refreshCustomApis(field.customapiid);
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
        }
    };

    // ── Computed selection state ──
    const selectedAssembly = selectedNode?.type === "assembly" ? (selectedNode.data as PluginAssembly) : null;
    const selectedPackage = selectedNode?.type === "package" ? (selectedNode.data as PluginPackage) : null;
    const selectedCustomApi = selectedNode?.type === "customapi" ? (selectedNode.data as CustomApi) : null;
    const selectedCustomApiField = selectedNode?.type === "customapi-requestparameter" || selectedNode?.type === "customapi-responseproperty"
        ? { kind: selectedNode.type === "customapi-requestparameter" ? "request" as const : "response" as const, value: selectedNode.data as CustomApiField }
        : null;
    // The API being edited: the selected API, or the API of the selected parameter or property
    const editedCustomApi = selectedCustomApi
        ?? (selectedCustomApiField ? customApis.find((a) => a.customapiid.toLowerCase() === selectedCustomApiField.value.customapiid.toLowerCase()) ?? null : null);

    // Managed identity target: an assembly that is part of a plug-in package uses the package's identity
    const managedIdentityTarget = useMemo(() => {
        if (selectedPackage) {
            return { kind: "package" as const, id: selectedPackage.pluginpackageid, name: selectedPackage.name, identityId: selectedPackage._managedidentityid_value, note: undefined };
        }
        if (selectedAssembly) {
            const parent = selectedAssembly._packageid_value ? packages.find((p) => p.pluginpackageid === selectedAssembly._packageid_value) : undefined;
            if (parent) {
                return {
                    kind: "package" as const,
                    id: parent.pluginpackageid,
                    name: parent.name,
                    identityId: parent._managedidentityid_value,
                    note: `Assembly ${selectedAssembly.name} is part of this package, so the identity is set on the package.`,
                };
            }
            return { kind: "assembly" as const, id: selectedAssembly.pluginassemblyid, name: selectedAssembly.name, identityId: selectedAssembly._managedidentityid_value, note: undefined };
        }
        return null;
    }, [selectedAssembly, selectedPackage, packages]);
    const canManageIdentity = managedIdentitySupported && managedIdentityTarget !== null;
    const managedIdentityName = (id?: string) => (id ? managedIdentityNames.get(id) ?? id : undefined);
    const selectedPluginType = getSelectedPluginType();
    const selectedStep = selectedNode?.type === "step" ? (selectedNode.data as ProcessingStep) : null;
    const selectedImage = selectedNode?.type === "image" ? (selectedNode.data as StepImage) : null;
    const selectedEndpoint = selectedNode?.type === "serviceendpoint" ? (selectedNode.data as ServiceEndpoint) : null;
    // A step belonging to a service endpoint (has serviceendpointid set)
    const selectedEndpointStep = (selectedNode?.type === "step" && (selectedNode.data as ProcessingStep).serviceendpointid)
        ? (selectedNode.data as ProcessingStep)
        : null;
    // Find the parent endpoint for a selected endpoint step
    const parentEndpoint: ServiceEndpoint | null = (() => {
        if (!selectedEndpointStep) return null;
        return serviceEndpoints.find((e) => e.serviceendpointid === selectedEndpointStep.serviceendpointid) ?? null;
    })();

    const stepPluginType: PluginType | null = (() => {
        if (selectedNode?.type === "step") {
            const step = selectedNode.data as ProcessingStep;
            for (const [, pts] of pluginTypes) {
                const pt = pts.find((p) => p.plugintypeid === step.plugintypeid);
                if (pt) return pt;
            }
            // Steps under a Custom API don't need their assembly loaded: the step dialog needs only the type's id and name.
            const typename = step.plugintypeid ? pluginTypeNames.get(step.plugintypeid.toLowerCase()) : undefined;
            if (step.plugintypeid && typename) {
                return {
                    plugintypeid: step.plugintypeid, name: typename, typename, friendlyname: typename, description: "",
                    isworkflowactivity: false, workflowactivitygroupname: "", pluginassemblyid: "", assemblyname: "",
                };
            }
        }
        return null;
    })();

    // The Update Step dialog needs the step's plug-in type. Without it, don't leave the dialog pending to pop up later.
    const stepPluginTypeMissing = selectedNode?.type === "step" && !(selectedNode.data as ProcessingStep).serviceendpointid && !stepPluginType;
    useEffect(() => {
        if (showUpdateStep && stepPluginTypeMissing) {
            setShowUpdateStep(false);
            notify("This step's plug-in type couldn't be found. Refresh and try again.", "error");
        }
        // notify only shows a toast
    }, [showUpdateStep, stepPluginTypeMissing]);

    // Flat stepId → ProcessingStep lookup built once per steps change, used by imageStep below.
    const stepById = useMemo(() => {
        const map = new Map<string, ProcessingStep>();
        for (const [, ss] of [...steps, ...customApiSteps]) {
            for (const s of ss) {
                map.set(s.sdkmessageprocessingstepid, s);
            }
        }
        return map;
    }, [steps, customApiSteps]);

    // When an image node is selected, find its parent step so the update-image dialog can be rendered.
    const imageStep: ProcessingStep | null = (() => {
        if (selectedNode?.type === "image") {
            const img = selectedNode.data as StepImage;
            return stepById.get(img.sdkmessageprocessingstepid) ?? null;
        }
        return null;
    })();

    // Context-sensitive toolbar state
    const canUpdate = !!(selectedAssembly || selectedStep || selectedImage || selectedEndpoint || selectedPackage || editedCustomApi);
    const stepIsMainOperation = !!selectedStep && isMainOperationStep(selectedStep);
    const canUnregister = !!(selectedAssembly || (selectedStep && !stepIsMainOperation) || selectedImage || selectedEndpoint || selectedPackage || editedCustomApi);
    const canRegisterStep = !!(selectedPluginType && !selectedPluginType.isworkflowactivity);
    const canRegisterImage = !!selectedStep;
    const isStepSelected = !!selectedStep;
    const stepIsEnabled = selectedStep?.statecode === 0;

    // ── Managed identity actions ──
    const handleSaveManagedIdentity = async (identityId: string | null, identitiesChanged: boolean) => {
        if (!managedIdentityTarget) return;
        if ((identityId ?? undefined) === managedIdentityTarget.identityId) {
            setShowManagedIdentity(false);
            if (identitiesChanged) void loadAll();
            return;
        }
        try {
            await client.linkManagedIdentity(managedIdentityTarget.kind, managedIdentityTarget.id, identityId);
            notify(identityId ? `Managed identity linked to ${managedIdentityTarget.name}.` : `Managed identity removed from ${managedIdentityTarget.name}.`);
            setShowManagedIdentity(false);
            void loadAll();
        } catch (err: unknown) {
            notify(err instanceof Error ? err.message : String(err), "error");
            throw err; // re-throw so the dialog can show the error inline
        }
    };

    const handleUpdateSelected = () => {
        if (selectedPackage) setShowUpdatePackage(true);
        else if (selectedAssembly) setShowUpdateAssembly(true);
        else if (selectedEndpointStep) setShowUpdateEndpointStep(true);
        else if (selectedStep) setShowUpdateStep(true);
        else if (selectedImage) setShowUpdateImage(true);
        else if (selectedEndpoint) setShowUpdateEndpoint(true);
        else if (editedCustomApi) setShowUpdateCustomApi(true);
    };

    const handleUnregisterSelected = () => {
        if (selectedPackage) void handleDeletePackage();
        else if (selectedAssembly) void handleUnregisterAssembly();
        else if (selectedStep) void handleUnregisterStep();
        else if (selectedImage) void handleUnregisterImage();
        else if (selectedEndpoint) void handleUnregisterServiceEndpoint();
        else if (selectedCustomApi) void handleDeleteCustomApi();
        else if (selectedCustomApiField) void handleDeleteCustomApiField();
    };

    // Double-click tree node → open update dialog
    const handleDoubleClickNode = (node: TreeNode) => {
        if (node.type === "package") {
            setSelectedNode(node);
            const pkg = node.data as PluginPackage;
            if (!pkg.ismanaged) setShowUpdatePackage(true);
        } else if (node.type === "assembly") {
            setSelectedNode(node);
            setShowUpdateAssembly(true);
        } else if (node.type === "step") {
            setSelectedNode(node);
            const step = node.data as ProcessingStep;
            if (step.serviceendpointid) {
                setShowUpdateEndpointStep(true);
            } else {
                setShowUpdateStep(true);
            }
        } else if (node.type === "image") {
            setSelectedNode(node);
            setShowUpdateImage(true);
        } else if (node.type === "serviceendpoint") {
            setSelectedNode(node);
            setShowUpdateEndpoint(true);
        } else if (node.type === "customapi" || node.type === "customapi-requestparameter" || node.type === "customapi-responseproperty") {
            setSelectedNode(node);
            setShowUpdateCustomApi(true);
        }
    };

    // Bottom grid data
    const bottomGridMode = (() => {
        if (!selectedNode) return "none" as const;
        if (selectedNode.type === "assembly") return "plugins" as const;
        if (selectedNode.type === "plugintype") return "steps" as const;
        if (selectedNode.type === "step") return "images" as const;
        return "none" as const;
    })();

    const bottomPluginTypes = selectedAssembly ? (pluginTypes.get(selectedAssembly.pluginassemblyid) ?? []) : [];
    const bottomSteps = selectedPluginType ? (steps.get(selectedPluginType.plugintypeid) ?? []) : [];
    const bottomImages = selectedStep ? (images.get(selectedStep.sdkmessageprocessingstepid) ?? []) : [];

    const managedCustomApiCount = customApis.filter((a) => a.ismanaged).length;
    const visibleCustomApis = showManagedCustomApis ? customApis : customApis.filter((a) => !a.ismanaged);
    const rawTreeNodes = buildTreeNodes(assemblies, packages, pluginTypes, steps, images, expandedIds, serviceEndpoints, endpointSteps, showPlugins, showEndpoints, viewMode, visibleCustomApis, customApiSteps);

    const treeNodes = searchTerm
        ? filterTreeForSearch(rawTreeNodes, searchTerm.toLowerCase())
        : rawTreeNodes;

    if (loading && assemblies.length === 0) {
        return (
            <div className="loading-container">
                <div className="loading-spinner" />
                <span>Loading…</span>
            </div>
        );
    }

    if (error && !isPPTB) {
        return (
            <div className="error-container">
                <span>⚠️ {error}</span>
            </div>
        );
    }

    return (
        <div className="page-layout">
            {/* Top toolbar */}
            <div className="main-toolbar">
                {/* Register dropdown */}
                <div className="toolbar-group" ref={dropdownRef}>
                    <button className="toolbar-btn" onClick={() => setShowRegisterDropdown((v) => !v)}>
                        Register <span className="dropdown-arrow">▾</span>
                    </button>
                    {showRegisterDropdown && (
                        <div className="toolbar-dropdown">
                            <div
                                className="toolbar-dropdown-item"
                                onClick={() => {
                                    setShowRegisterAssembly(true);
                                    setShowRegisterDropdown(false);
                                }}
                            >
                                New Assembly
                            </div>
                            <div
                                className="toolbar-dropdown-item"
                                onClick={() => {
                                    setShowRegisterPackage(true);
                                    setShowRegisterDropdown(false);
                                }}
                            >
                                New Package
                            </div>
                            {customApiSupported && (
                                <div
                                    className="toolbar-dropdown-item"
                                    onClick={() => {
                                        setShowRegisterCustomApi(true);
                                        setShowRegisterDropdown(false);
                                    }}
                                >
                                    New Custom API
                                </div>
                            )}
                            {canRegisterStep && (
                                <div
                                    className="toolbar-dropdown-item"
                                    onClick={() => {
                                        setShowRegisterStep(true);
                                        setShowRegisterDropdown(false);
                                    }}
                                >
                                    New Step
                                </div>
                            )}
                            {canRegisterImage && (
                                <div
                                    className="toolbar-dropdown-item"
                                    onClick={() => {
                                        setShowRegisterImage(true);
                                        setShowRegisterDropdown(false);
                                    }}
                                >
                                    New Image
                                </div>
                            )}
                            {selectedEndpoint && (
                                <div
                                    className="toolbar-dropdown-item"
                                    onClick={() => {
                                        setShowRegisterEndpointStep(true);
                                        setShowRegisterDropdown(false);
                                    }}
                                >
                                    New Endpoint Step
                                </div>
                            )}
                            <div
                                className="toolbar-dropdown-item"
                                onClick={() => {
                                    setShowRegisterWebhook(true);
                                    setShowRegisterDropdown(false);
                                }}
                            >
                                New Webhook
                            </div>
                            <div
                                className="toolbar-dropdown-item"
                                onClick={() => {
                                    setShowRegisterServiceEndpoint(true);
                                    setShowRegisterDropdown(false);
                                }}
                            >
                                New Service Endpoint
                            </div>
                        </div>
                    )}
                </div>

                {/* View dropdown */}
                <div className="toolbar-group" ref={viewDropdownRef}>
                    <button className="toolbar-btn" onClick={() => setShowViewDropdown((v) => !v)}>
                        View: {VIEW_LABELS[viewMode]} <span className="dropdown-arrow">▾</span>
                    </button>
                    {showViewDropdown && (
                        < div className="toolbar-dropdown">
                            <div
                                className={`toolbar-dropdown-item${viewMode === 'assemblies' ? ' toolbar-dropdown-item--active' : ''}`}
                                onClick={() => { setViewMode('assemblies'); setShowViewDropdown(false); setSelectedNode(null); }}
                            >
                                Assemblies
                            </div>
                            <div
                                className={`toolbar-dropdown-item${viewMode === 'packages' ? ' toolbar-dropdown-item--active' : ''}`}
                                onClick={() => { setViewMode('packages'); setShowViewDropdown(false); setSelectedNode(null); }}
                            >
                                Packages
                            </div>
                            {customApiSupported && (
                                <div
                                    className={`toolbar-dropdown-item${viewMode === 'customapis' ? ' toolbar-dropdown-item--active' : ''}`}
                                    onClick={() => { setViewMode('customapis'); setShowViewDropdown(false); setSelectedNode(null); }}
                                >
                                    Custom APIs
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="toolbar-separator" />

                <div className="toolbar-group">
                    <button className="toolbar-btn" onClick={handleUpdateSelected} disabled={!canUpdate}>
                        Update
                    </button>
                    <button className="toolbar-btn danger" onClick={handleUnregisterSelected} disabled={!canUnregister}>
                        Unregister
                    </button>
                </div>

                {canManageIdentity && (
                    <>
                        <div className="toolbar-separator" />
                        <div className="toolbar-group">
                            <button className="toolbar-btn" onClick={() => setShowManagedIdentity(true)} title="Link a managed identity to the selected assembly or package">
                                Managed Identity
                            </button>
                        </div>
                    </>
                )}

                <div className="toolbar-separator" />

                <div className="toolbar-group">
                    <button className="toolbar-btn" onClick={() => void loadAll()} disabled={loading}>
                        {loading ? "Refreshing…" : "Refresh"}
                    </button>
                </div>

                <div className="toolbar-separator" />

                <div className="toolbar-group toolbar-filter-group">
                    {viewMode === 'customapis' ? (
                        <label className="toolbar-filter-label" title="Managed APIs come from managed solutions, including Microsoft's own.">
                            <input type="checkbox" checked={showManagedCustomApis} onChange={(e) => toggleManagedCustomApis(e.target.checked)} />
                            Managed ({managedCustomApiCount})
                        </label>
                    ) : (
                        <>
                            <label className="toolbar-filter-label">
                                <input type="checkbox" checked={showPlugins} onChange={(e) => setShowPlugins(e.target.checked)} />
                                Plugins
                            </label>
                            <label className="toolbar-filter-label">
                                <input type="checkbox" checked={showEndpoints} onChange={(e) => setShowEndpoints(e.target.checked)} />
                                Endpoints
                            </label>
                        </>
                    )}
                </div>

                {isStepSelected && !stepIsMainOperation && (
                    <>
                        <div className="toolbar-separator" />
                        <div className="toolbar-group">
                            <button className="toolbar-btn" onClick={() => void handleEnableStep()} disabled={stepIsEnabled}>
                                Enable
                            </button>
                            <button className="toolbar-btn" onClick={() => void handleDisableStep()} disabled={!stepIsEnabled}>
                                Disable
                            </button>
                        </div>
                    </>
                )}
                {(selectedPluginType || selectedAssembly) && (
                    <>
                        <div className="toolbar-separator" />
                        <div className="toolbar-group">
                            <button
                                className="toolbar-btn"
                                disabled={bulkToggling}
                                onClick={() => {
                                    if (selectedPluginType) void handleEnableAllStepsForPluginType();
                                    else void handleEnableAllStepsForAssembly();
                                }}
                            >
                                {bulkToggling ? <><span className="toolbar-spinner" /> Enabling…</> : "Enable All"}
                            </button>
                            <button
                                className="toolbar-btn"
                                disabled={bulkToggling}
                                onClick={() => {
                                    if (selectedPluginType) void handleDisableAllStepsForPluginType();
                                    else void handleDisableAllStepsForAssembly();
                                }}
                            >
                                {bulkToggling ? <><span className="toolbar-spinner" /> Disabling…</> : "Disable All"}
                            </button>
                        </div>
                    </>
                )}
            </div>

            {/* Page subtitle */}
            <div className="page-subtitle">Registered Plugins &amp; Custom Workflow Activities</div>

            {/* Error banner */}
            {error && isPPTB && <div className="error-banner">⚠️ {error}</div>}

            {/* Content area: tree + details */}
            <div className="content-area">
                {/* Left: tree */}
                <div className="left-panel">
                    <div className="left-panel-header">
                        <input
                            className="tree-search"
                            type="text"
                            placeholder="Search assemblies, plugins, steps…"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                        {searchTerm && (
                            <button className="tree-search-clear" onClick={() => setSearchTerm("")} title="Clear search">✕</button>
                        )}
                    </div>
                    <PluginTree
                        nodes={treeNodes}
                        selectedId={selectedNode?.id ?? null}
                        onSelectNode={(node) => void handleSelectNode(node)}
                        onToggleExpand={(id) => void handleToggleExpand(id)}
                        onDoubleClickNode={handleDoubleClickNode}
                        emptyMessage={
                            searchTerm
                                ? `No results for "${searchTerm}"`
                                : viewMode === 'customapis'
                                    ? !showManagedCustomApis && managedCustomApiCount > 0
                                        ? `No unmanaged Custom APIs. Tick Managed to show the ${managedCustomApiCount} managed ones, or click Register → New Custom API to add one.`
                                        : "No Custom APIs found. Click Register → New Custom API to add one."
                                    : "No assemblies found. Click Register → New Assembly to add one."
                        }
                    />
                </div>

                {/* Right: details */}
                <div className="right-panel">
                    {!selectedNode && <div className="details-placeholder">Select an item from the tree to view its properties.</div>}
                    {selectedPackage && (
                        <PackageDetails
                            pkg={selectedPackage}
                            managedIdentitySupported={managedIdentitySupported}
                            managedIdentityName={managedIdentityName(selectedPackage._managedidentityid_value)}
                            onManageIdentity={() => setShowManagedIdentity(true)}
                            onUpdate={() => setShowUpdatePackage(true)}
                            onDelete={() => void handleDeletePackage()}
                        />
                    )}
                    {selectedAssembly && (
                        <AssemblyDetails
                            assembly={selectedAssembly}
                            managedIdentitySupported={managedIdentitySupported}
                            managedIdentityName={managedIdentityName(managedIdentityTarget?.identityId)}
                            identityFromPackage={managedIdentityTarget?.kind === "package" ? managedIdentityTarget.name : undefined}
                            onManageIdentity={() => setShowManagedIdentity(true)}
                            onSave={(desc) => handleSaveAssemblyDescription(desc)}
                            onUpdate={() => setShowUpdateAssembly(true)}
                            onUnregister={() => void handleUnregisterAssembly()}
                        />
                    )}
                    {selectedPluginType && <PluginTypeDetails pluginType={selectedPluginType} onRegisterStep={() => setShowRegisterStep(true)} />}
                    {selectedStep && (
                        <StepDetails
                            step={selectedStep}
                            onSave={(desc) => handleSaveStepDescription(desc)}
                            onRegisterImage={() => setShowRegisterImage(true)}
                            onEnable={() => void handleEnableStep()}
                            onDisable={() => void handleDisableStep()}
                            onUnregister={() => void handleUnregisterStep()}
                            onUpdate={() => setShowUpdateStep(true)}
                        />
                    )}
                    {selectedImage && (
                        <ImageDetails
                            image={selectedImage}
                            onSave={(desc) => handleSaveImageDescription(desc)}
                            onUpdate={() => setShowUpdateImage(true)}
                            onUnregister={() => void handleUnregisterImage()}
                        />
                    )}
                    {editedCustomApi && (selectedCustomApi || selectedCustomApiField) && (
                        <CustomApiDetails
                            api={editedCustomApi}
                            field={selectedCustomApiField ?? undefined}
                            pluginTypeName={editedCustomApi.plugintypeid ? pluginTypeNames.get(editedCustomApi.plugintypeid.toLowerCase()) : undefined}
                            onUpdate={() => setShowUpdateCustomApi(true)}
                            onDelete={() => void (selectedCustomApi ? handleDeleteCustomApi() : handleDeleteCustomApiField())}
                        />
                    )}
                    {selectedEndpoint && (
                        <ServiceEndpointDetails
                            endpoint={selectedEndpoint}
                            onSave={(desc) => handleSaveEndpointDescription(desc)}
                            onUpdate={() => setShowUpdateEndpoint(true)}
                            onUnregister={() => void handleUnregisterServiceEndpoint()}
                            onRegisterStep={() => setShowRegisterEndpointStep(true)}
                        />
                    )}
                </div>
            </div>

            {/* Bottom grid */}
            <div className="bottom-grid-section">
                <BottomGrid mode={bottomGridMode} pluginTypes={bottomPluginTypes} steps={bottomSteps} images={bottomImages} />
            </div>

            {/* Dialogs */}
            {managedIdentityTarget && (
                <ManagedIdentityDialog
                    isOpen={showManagedIdentity}
                    targetLabel={`${managedIdentityTarget.kind === "package" ? "Package" : "Assembly"}: ${managedIdentityTarget.name}`}
                    targetNote={managedIdentityTarget.note}
                    defaultIdentityName={`${managedIdentityTarget.name} Identity`}
                    currentIdentityId={managedIdentityTarget.identityId}
                    onSave={(identityId, identitiesChanged) => handleSaveManagedIdentity(identityId, identitiesChanged)}
                    onIdentitiesChanged={() => void loadAll()}
                    onClose={() => setShowManagedIdentity(false)}
                />
            )}
            <RegisterCustomApiDialog
                isOpen={showRegisterCustomApi}
                assemblies={assemblies}
                onSave={(draft, solution) => handleCreateCustomApi(draft, solution)}
                onClose={() => setShowRegisterCustomApi(false)}
            />
            {editedCustomApi && (
                <RegisterCustomApiDialog
                    isOpen={showUpdateCustomApi}
                    existing={editedCustomApi}
                    assemblies={assemblies}
                    onSave={(draft, _solution, childSolutions) => handleUpdateCustomApi(draft, childSolutions)}
                    onClose={() => setShowUpdateCustomApi(false)}
                />
            )}
            <RegisterPackageDialog
                isOpen={showRegisterPackage}
                isUpdate={false}
                onCreate={handleCreatePackage}
                onClose={() => setShowRegisterPackage(false)}
            />
            <RegisterPackageDialog
                isOpen={showUpdatePackage}
                isUpdate={true}
                existingPackage={selectedPackage ?? undefined}
                onUpdate={handleUpdatePackage}
                onClose={() => setShowUpdatePackage(false)}
            />
            <RegisterAssemblyDialog
                isOpen={showRegisterAssembly}
                isUpdate={false}
                packages={packages}
                onCreatePackage={() => { setShowRegisterAssembly(false); setShowRegisterPackage(true); }}
                onRegister={(content, name, isolationMode, description, packageId) => handleRegisterAssembly(content, name, isolationMode, description, packageId)}
                onClose={() => setShowRegisterAssembly(false)}
            />
            <RegisterAssemblyDialog
                isOpen={showUpdateAssembly}
                isUpdate={true}
                existingAssembly={selectedAssembly ?? undefined}
                packages={packages}
                onRegister={(content, name, isolationMode, description, packageId) => handleUpdateAssembly(content, name, isolationMode, description, packageId)}
                onClose={() => setShowUpdateAssembly(false)}
            />
            {(selectedPluginType || stepPluginType) && (
                <RegisterStepDialog
                    customApis={customApis}
                    isOpen={showRegisterStep}
                    isUpdate={false}
                    pluginType={(selectedPluginType ?? stepPluginType)!}
                    onRegister={(stepData) => handleRegisterStep(stepData)}
                    onClose={() => setShowRegisterStep(false)}
                />
            )}
            {selectedStep && stepPluginType && (
                <RegisterStepDialog
                    customApis={customApis}
                    isOpen={showUpdateStep}
                    isUpdate={true}
                    pluginType={stepPluginType}
                    existingStep={selectedStep}
                    onRegister={(stepData) => handleUpdateStep(stepData)}
                    onClose={() => setShowUpdateStep(false)}
                />
            )}
            {selectedStep && (
                <RegisterImageDialog
                    isOpen={showRegisterImage}
                    isUpdate={false}
                    step={selectedStep}
                    onRegister={(imageData) => handleRegisterImage(imageData)}
                    onClose={() => setShowRegisterImage(false)}
                />
            )}
            {selectedImage && imageStep && (
                <RegisterImageDialog
                    isOpen={showUpdateImage}
                    isUpdate={true}
                    step={imageStep}
                    existingImage={selectedImage}
                    onRegister={(imageData) => handleUpdateImage(imageData)}
                    onClose={() => setShowUpdateImage(false)}
                />
            )}
            <RegisterServiceEndpointDialog
                isOpen={showRegisterWebhook}
                isUpdate={false}
                isWebhook={true}
                onSave={(data) => handleRegisterServiceEndpoint(data)}
                onClose={() => setShowRegisterWebhook(false)}
            />
            <RegisterServiceEndpointDialog
                isOpen={showRegisterServiceEndpoint}
                isUpdate={false}
                isWebhook={false}
                onSave={(data) => handleRegisterServiceEndpoint(data)}
                onClose={() => setShowRegisterServiceEndpoint(false)}
            />
            <RegisterServiceEndpointDialog
                isOpen={showUpdateEndpoint}
                isUpdate={true}
                isWebhook={selectedEndpoint?.contract === 8}
                existingEndpoint={selectedEndpoint ?? undefined}
                onSave={(data) => handleUpdateServiceEndpoint(data)}
                onClose={() => setShowUpdateEndpoint(false)}
            />
            {(selectedEndpoint ?? parentEndpoint) && (
                <RegisterEndpointStepDialog
                    customApis={customApis}
                    isOpen={showRegisterEndpointStep}
                    isUpdate={false}
                    endpoint={(selectedEndpoint ?? parentEndpoint)!}
                    onRegister={(stepData) => handleRegisterEndpointStep(stepData)}
                    onClose={() => setShowRegisterEndpointStep(false)}
                />
            )}
            {selectedEndpointStep && parentEndpoint && (
                <RegisterEndpointStepDialog
                    customApis={customApis}
                    isOpen={showUpdateEndpointStep}
                    isUpdate={true}
                    endpoint={parentEndpoint}
                    existingStep={selectedEndpointStep}
                    onRegister={(stepData) => handleUpdateEndpointStep(stepData)}
                    onClose={() => setShowUpdateEndpointStep(false)}
                />
            )}
        </div>
    );
}
