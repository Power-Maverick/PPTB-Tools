import { useState, useRef, useEffect } from "react";
import type { ChangeEvent } from "react";
import type { PluginPackage } from "../models/interfaces";
import { DataverseClient } from "../utils/DataverseClient";
import type { CreatePackageInput } from "../utils/DataverseClient";
import { hasDoublePrefix, packageNameFor, splitPackageName } from "../utils/packageNaming";
import type { PackageSolutionOption } from "../utils/packageNaming";
import { readNuspec } from "../utils/nuspec";

const client = new DataverseClient();

interface RegisterPackageDialogProps {
    isOpen: boolean;
    isUpdate: boolean;
    existingPackage?: PluginPackage;
    /** Called to register a new package. */
    onCreate?: (input: CreatePackageInput) => Promise<void>;
    /** Called with the new base64 .nupkg content to update an existing package. */
    onUpdate?: (content: string) => Promise<void>;
    onClose: () => void;
}

/**
 * Registers or updates a plug-in package, mirroring the XrmToolBox Plugin Registration tool: the prefix
 * comes from the chosen solution's publisher, and the name and version come from the .nupkg's .nuspec.
 */
export function RegisterPackageDialog({
    isOpen,
    isUpdate,
    existingPackage,
    onCreate,
    onUpdate,
    onClose,
}: RegisterPackageDialogProps) {
    const existing = splitPackageName(existingPackage?.name ?? "");
    const [packageId, setPackageId] = useState("");
    const [version, setVersion] = useState("");
    const [content, setContent] = useState("");
    const [saving, setSaving] = useState(false);
    const [fileError, setFileError] = useState("");
    const [solutions, setSolutions] = useState<PackageSolutionOption[]>([]);
    const [solutionId, setSolutionId] = useState("");
    const [addToSolution, setAddToSolution] = useState(false);
    // A package id that already carries the prefix registers with the prefix twice unless the user keeps it.
    const [keepDoublePrefix, setKeepDoublePrefix] = useState(false);
    const [loadingSolutions, setLoadingSolutions] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        const { packageId: existingId } = splitPackageName(existingPackage?.name ?? "");
        setPackageId(existingId);
        setVersion(existingPackage?.version ?? "");
        setContent("");
        setSaving(false);
        setFileError("");
        setSolutionId("");
        setAddToSolution(false);
        setKeepDoublePrefix(false);
        if (fileRef.current) fileRef.current.value = "";
        if (!isUpdate) {
            let cancelled = false;
            setLoadingSolutions(true);
            client
                .fetchPackageSolutions()
                .then((list) => {
                    if (cancelled) return;
                    setSolutions(list);
                })
                .catch((err: unknown) => !cancelled && setFileError(err instanceof Error ? err.message : String(err)))
                .finally(() => !cancelled && setLoadingSolutions(false));
            return () => { cancelled = true; };
        }
    }, [isOpen, isUpdate, existingPackage]);

    if (!isOpen) return null;

    const solution = solutions.find((s) => s.solutionid === solutionId);
    const prefix = isUpdate ? existing.prefix : solution?.prefix ?? "";
    const doublePrefix = !isUpdate && hasDoublePrefix(prefix, packageId);
    const canSubmit = isUpdate ? !!content : !!content && !!solution && !!prefix && !!packageId && (!doublePrefix || keepDoublePrefix);

    const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
        setFileError("");
        setContent("");
        setKeepDoublePrefix(false);
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.name.toLowerCase().endsWith(".nupkg")) {
            setFileError("Please select a .nupkg file.");
            return;
        }
        try {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const nuspec = await readNuspec(bytes);
            if (!nuspec.version) throw new Error("The package's .nuspec has no <version>.");
            setPackageId(nuspec.id);
            setVersion(nuspec.version);
            let binary = "";
            for (let i = 0; i < bytes.length; i += 0x8000) {
                binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            }
            setContent(btoa(binary));
        } catch (err: unknown) {
            setFileError(err instanceof Error ? err.message : String(err));
        }
    };

    const handleSubmit = async () => {
        if (!canSubmit) return;
        setSaving(true);
        try {
            if (isUpdate) {
                await onUpdate?.(content);
            } else if (solution) {
                await onCreate?.({ name: packageNameFor(prefix, packageId), version, content, solution, addToSolution });
            }
        } catch {
            // The caller has already reported the error.
        } finally {
            setSaving(false);
        }
    };

    const title = isUpdate ? `Update Package: ${existingPackage?.name ?? ""}` : "Register New Package";

    return (
        <div className="dialog-overlay">
            <div className="dialog">
                <div className="dialog-header">
                    <span className="dialog-title">{title}</span>
                    <button className="dialog-close" onClick={onClose} aria-label="Close dialog" title="Close dialog">✕</button>
                </div>
                <div className="dialog-body">
                    <div className="form-row">
                        <label className="form-label">Package File (.nupkg) *</label>
                        <input
                            ref={fileRef}
                            type="file"
                            accept=".nupkg"
                            className="form-input"
                            onChange={(e) => void handleFileChange(e)}
                        />
                        {fileError && <span style={{ color: "var(--button-danger-bg)", fontSize: 12 }}>{fileError}</span>}
                    </div>
                    {!isUpdate && (
                        <div className="form-row">
                            <label className="form-label">Solution *</label>
                            <select
                                className="form-select"
                                value={solutionId}
                                onChange={(e) => { setSolutionId(e.target.value); setKeepDoublePrefix(false); }}
                                disabled={loadingSolutions}
                                required
                            >
                                <option value="" disabled>{loadingSolutions ? "Loading solutions…" : "Select a solution"}</option>
                                {solutions.map((s) => (
                                    <option key={s.solutionid} value={s.solutionid}>{s.friendlyname}</option>
                                ))}
                            </select>
                            {!loadingSolutions && solutions.length === 0 && (
                                <div className="form-hint form-hint-error">No unmanaged solution is available. Create one first.</div>
                            )}
                        </div>
                    )}
                    <div className="form-row">
                        <label className="form-label">Name</label>
                        <div style={{ display: "flex", gap: 6 }}>
                            <input type="text" className="form-input" style={{ width: 90 }} value={prefix} readOnly aria-label="Prefix" />
                            <input type="text" className="form-input" value={packageId} readOnly aria-label="Package id" placeholder="Read from the .nupkg" />
                        </div>
                        <div className="form-hint">
                            The solution publisher's prefix and the package id from the .nuspec. The package is registered as {prefix && packageId ? <strong>{packageNameFor(prefix, packageId)}</strong> : "prefix_id"}.
                        </div>
                        {doublePrefix && (
                            <div className="form-hint form-hint-error" role="alert">
                                <div>
                                    The package id already starts with <strong>{prefix}_</strong>, so the prefix would appear twice: <strong>{packageNameFor(prefix, packageId)}</strong>. Keep this name, or close this dialog, remove <strong>{prefix}_</strong> from the package id (&lt;PackageId&gt; in the plug-in project), rebuild and upload the package again.
                                </div>
                                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                                    <button type="button" className={keepDoublePrefix ? "btn-primary" : "btn-secondary"} onClick={() => setKeepDoublePrefix(true)}>
                                        Keep {packageNameFor(prefix, packageId)}
                                    </button>
                                    <button type="button" className="btn-secondary" onClick={onClose}>
                                        Close &amp; Rename
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                    <div className="form-row">
                        <label className="form-label">Version</label>
                        <input type="text" className="form-input" value={version} readOnly placeholder="Read from the .nupkg" />
                    </div>
                    {!isUpdate && (
                        <label className="form-checkbox-row">
                            <input type="checkbox" checked={addToSolution} onChange={(e) => setAddToSolution(e.target.checked)} />
                            Add to solution
                        </label>
                    )}
                </div>
                <div className="dialog-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
                    <button className="btn-primary" onClick={() => void handleSubmit()} disabled={saving || loadingSolutions || !canSubmit}>
                        {saving ? "Saving…" : isUpdate ? "Update" : "Register"}
                    </button>
                </div>
            </div>
        </div>
    );
}
