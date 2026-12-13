import { afterEach, expect, test, vi } from "vitest";
import { MigrationEngine } from "../src/utils/MigrationEngine";

afterEach(() => vi.unstubAllGlobals());

const config = {
    entityLogicalName: "account", entityDisplayName: "Account", operations: ["create", "update"] as ("create" | "update")[], batchSize: 50,
    fieldMappings: [{ sourceField: "source_lookup", targetField: "target_lookup", isEnabled: true, fieldType: "Lookup" }],
    lookupMappings: [{ fieldName: "source_lookup", fieldDisplayName: "Lookup", targetEntity: "contact", strategy: "manual" as const, manualMappings: new Map([["source", "mapped"]]) }],
};

const relationships = [
    { ReferencingAttribute: "target_lookup", ReferencedEntity: "account", ReferencingEntityNavigationPropertyName: "target_lookup_account" },
    { ReferencingAttribute: "target_lookup", ReferencedEntity: "contact", ReferencingEntityNavigationPropertyName: "Custom_Lookup_Contact" },
];

test("create and update use destination navigation and entity-set names for mapped lookups", async () => {
    const api = {
        getEntityMetadata: vi.fn(async (entity: string) => entity === "account"
            ? { PrimaryIdAttribute: "accountid", PrimaryNameAttribute: "name" }
            : { EntitySetName: "irregular_contacts" }),
        getEntityRelatedMetadata: vi.fn(async () => ({ value: relationships })),
        retrieve: vi.fn(async (_entity: string, id: string) => id === "existing" ? {} : null),
        create: vi.fn(async () => ({ id: "created" })),
        update: vi.fn(async () => {}),
    };
    vi.stubGlobal("window", { dataverseAPI: api });
    const records = ["new", "existing"].map((id) => ({
        action: "CREATE" as const, data: { accountid: id, _source_lookup_value: "{source}" }, primaryId: id, primaryName: id,
    }));
    await new MigrationEngine(0, 3).migrateRecords(config, records, () => {});

    expect(api.create).toHaveBeenCalledWith("account", { "Custom_Lookup_Contact@odata.bind": "/irregular_contacts(mapped)" }, 3);
    expect(api.update).toHaveBeenCalledWith("account", "existing", { "Custom_Lookup_Contact@odata.bind": "/irregular_contacts(mapped)" }, 3);
    expect(api.getEntityRelatedMetadata).toHaveBeenCalledOnce();
    expect(api.getEntityRelatedMetadata).toHaveBeenCalledWith("account", "ManyToOneRelationships", expect.arrayContaining(["ReferencingEntityNavigationPropertyName"]), 3);
    expect(api.getEntityMetadata).toHaveBeenCalledWith("contact", true, ["EntitySetName"], 3);
});

test.each([
    ["no relationship", []],
    ["ambiguous relationships", [relationships[1], relationships[1]]],
])("does not write when there is %s", async (_description, value) => {
    const api = {
        getEntityMetadata: vi.fn(async () => ({ PrimaryIdAttribute: "accountid", PrimaryNameAttribute: "name" })),
        getEntityRelatedMetadata: vi.fn(async () => ({ value })),
        create: vi.fn(),
        update: vi.fn(),
    };
    vi.stubGlobal("window", { dataverseAPI: api });
    let progress: any;
    await new MigrationEngine(0, 1).migrateRecords(config, [{
        action: "CREATE", data: { accountid: "new", _source_lookup_value: "source" }, primaryId: "new", primaryName: "new",
    }], (next) => { progress = next; });

    expect(progress.failed).toBe(1);
    expect(progress.records[0].errorMessage).toContain("Unable to resolve navigation property");
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
});

test("does not guess an entity set name when destination metadata is missing", async () => {
    const api = {
        getEntityMetadata: vi.fn(async (entity: string) => entity === "account" ? { PrimaryIdAttribute: "accountid" } : {}),
        getEntityRelatedMetadata: vi.fn(async () => ({ value: relationships })),
        create: vi.fn(),
    };
    vi.stubGlobal("window", { dataverseAPI: api });
    let progress: any;
    await new MigrationEngine(0, 1).migrateRecords(config, [{
        action: "CREATE", data: { accountid: "new", _source_lookup_value: "source" }, primaryId: "new", primaryName: "new",
    }], (next) => { progress = next; });

    expect(progress.failed).toBe(1);
    expect(progress.records[0].errorMessage).toContain("Unable to resolve entity set name");
    expect(api.create).not.toHaveBeenCalled();
});
