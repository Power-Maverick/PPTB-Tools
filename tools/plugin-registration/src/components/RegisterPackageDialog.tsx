import { useState, useRef, useEffect } from "react";
import type { ChangeEvent } from "react";
import type { PluginPackage } from "../models/interfaces";
import { DataverseClient } from "../utils/DataverseClient";
import { derivePackageUniqueName, validatePackageUniqueName } from "../utils/packageNaming";
import type { PackageSolutionOption } from "../utils/packageNaming";

const client = new DataverseClient();

interface RegisterPackageDialogProps {
    isOpen: boolean;
    isUpdate: boolean;
    existingPackage?: PluginPackage;
    /**
     * solutionUniqueName is the solution to create the package in, or undefined for the Default Solution.
     * It is only set when registering a new package.
     */
    onRegister: (name: string, uniquename: string, version: string, content: string, solutionUniqueName?: string) => Promise<void>;
    onClose: () => void;
}

export function RegisterPackageDialog({
    isOpen,
    isUpdate,
    existingPackage,
    onRegister,
    onClose,
}: RegisterPackageDialogProps) {
    const [name, setName] = useState(existingPackage?.name ?? "");
    const [uniquename, setUniquename] = useState(existingPackage?.uniquename ?? "");
    const [version, setVersion] = useState(existingPackage?.version ?? "1.0.0.0");
    const [content, setContent] = useState("");
    const [saving, setSaving] = useState(false);
    const [fileError, setFileError] = useState("");
    const [solutions, setSolutions] = useState<PackageSolutionOption[]>([]);
    const [solutionUniqueName, setSolutionUniqueName] = useState("");
    const [uniquenameTouched, setUniquenameTouched] = useState(false);
    const [loadingSolutions, setLoadingSolutions] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        setName(existingPackage?.name ?? "");
        setUniquename(existingPackage?.uniquename ?? "");
        setVersion(existingPackage?.version ?? "1.0.0.0");
        setContent("");
        setSaving(false);
        setFileError("");
        setSolutionUniqueName("");
        setUniquenameTouched(false);
        if (fileRef.current) fileRef.current.value = "";
        if (!isUpdate) {
            let cancelled = false;
            setLoadingSolutions(true);
            client
                .fetchPackageSolutions()
                .then((list) => {
                    if (cancelled) return;
                    setSolutions(list);
                    // Start on the Default Solution, which is where a package goes when none is chosen.
                    setSolutionUniqueName(list.find((s) => s.isDefault)?.uniquename ?? "");
                })
                .catch((err: unknown) => !cancelled && setFileError(err instanceof Error ? err.message : String(err)))
                .finally(() => !cancelled && setLoadingSolutions(false));
            return () => { cancelled = true; };
        }
    }, [isOpen, isUpdate, existingPackage]);

    const solution = solutions.find((s) => s.uniquename === solutionUniqueName);
    const prefix = solution?.prefix ?? "";

    // Keep the suggested unique name in step with the display name and prefix until the user types their own.
    useEffect(() => {
        if (!isOpen || isUpdate || uniquenameTouched) return;
        setUniquename(derivePackageUniqueName(name, prefix));
    }, [isOpen, isUpdate, uniquenameTouched, name, prefix]);

    if (!isOpen) return null;

    const nameError = isUpdate || !uniquename.trim() ? null : validatePackageUniqueName(uniquename, solution, solutions);

    const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        setFileError("");
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.name.toLowerCase().endsWith(".nupkg")) {
            setFileError("Please select a .nupkg file.");
            return;
        }
        const reader = new FileReader();
        reader.onload = (ev) => {
            const result = ev.target?.result as string;
            // result is "data:application/zip;base64,XXXX" — strip the prefix
            const base64 = result.split(",")[1] ?? "";
            setContent(base64);
        };
        reader.readAsDataURL(file);
    };

    const handleSubmit = async () => {
        if (!content) { setFileError("Please select a .nupkg file."); return; }
        if (!name.trim()) { setFileError("Name is required."); return; }
        if (!version.trim()) { setFileError("Version is required."); return; }
        if (!isUpdate) {
            const error = validatePackageUniqueName(uniquename, solution, solutions);
            if (error) { setFileError(error); return; }
        }
        setSaving(true);
        try {
            // The Default Solution is used when no solution is named, so it isn't sent.
            const target = isUpdate || !solution || solution.isDefault ? undefined : solution.uniquename;
            await onRegister(name.trim(), uniquename.trim(), version.trim(), content, target);
        } finally {
            setSaving(false);
        }
    };

    const title = isUpdate
        ? `Update Package: ${existingPackage?.name ?? ""}`
        : "Register New Package";

    return (
        <div className="dialog-overlay">
            <div className="dialog">
                <div className="dialog-header">
                    <span className="dialog-title">{title}</span>
                    <button
                        className="dialog-close"
                        onClick={onClose}
                        aria-label="Close dialog"
                        title="Close dialog"
                    >✕</button>
                </div>
                <div className="dialog-body">
                    {!isUpdate && (
                        <div className="form-row">
                            <label className="form-label">Display Name *</label>
                            <input
                                type="text"
                                className="form-input"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="e.g. Contoso Plugins Package"
                            />
                        </div>
                    )}
                    {isUpdate && (
                        <div className="form-row">
                            <label className="form-label">Display Name</label>
                            <span className="prop-value">{existingPackage?.name}</span>
                        </div>
                    )}
                    {!isUpdate && (
                        <div className="form-row">
                            <label className="form-label">Solution *</label>
                            <select className="form-select" value={solutionUniqueName} onChange={(e) => setSolutionUniqueName(e.target.value)} disabled={loadingSolutions}>
                                {!solutions.some((s) => s.isDefault) && <option value="">(None)</option>}
                                {solutions.map((s) => (
                                    <option key={s.uniquename} value={s.uniquename}>
                                        {`${s.isDefault ? "Default Solution" : s.friendlyname} (${s.prefix}_)`}
                                    </option>
                                ))}
                            </select>
                            <div className="form-hint">
                                The package is created in this solution, and its unique name must start with the prefix of the solution's publisher.
                            </div>
                        </div>
                    )}
                    <div className="form-row">
                        <label className="form-label">Unique Name {isUpdate ? "" : "*"}</label>
                        {isUpdate ? (
                            <span className="prop-value" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                                {existingPackage?.uniquename} <em>(read-only)</em>
                            </span>
                        ) : (
                            <input
                                type="text"
                                className="form-input"
                                value={uniquename}
                                onChange={(e) => { setUniquenameTouched(true); setUniquename(e.target.value); }}
                                placeholder={`e.g. ${prefix || "contoso"}_ContosoPluginsPackage`}
                            />
                        )}
                        {nameError && <div className="form-hint form-hint-error">{nameError}</div>}
                    </div>
                    <div className="form-row">
                        <label className="form-label">Version *</label>
                        <input
                            type="text"
                            className="form-input"
                            value={version}
                            onChange={(e) => setVersion(e.target.value)}
                            placeholder="e.g. 1.0.0.0"
                        />
                    </div>
                    <div className="form-row">
                        <label className="form-label">Package File (.nupkg) *</label>
                        <input
                            ref={fileRef}
                            type="file"
                            accept=".nupkg"
                            className="form-input"
                            onChange={handleFileChange}
                        />
                        {fileError && <span style={{ color: "var(--button-danger-bg)", fontSize: 12 }}>{fileError}</span>}
                    </div>
                </div>
                <div className="dialog-footer">
                    <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
                    <button
                        className="btn-primary"
                        onClick={() => void handleSubmit()}
                        disabled={saving || !content || loadingSolutions}
                    >
                        {saving ? "Saving…" : isUpdate ? "Update" : "Register"}
                    </button>
                </div>
            </div>
        </div>
    );
}
