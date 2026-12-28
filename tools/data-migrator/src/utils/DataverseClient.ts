import { BusinessUnitRecord, DataverseEntity, DataverseField, TeamRecord, UserRecord } from "../models/interfaces";

/**
 * Safely extract the localized label from Dataverse metadata fields
 */
function extractLabel(value: any): string | undefined {
    if (!value) {
        return undefined;
    }

    if (typeof value === "string") {
        return value;
    }

    return value?.UserLocalizedLabel?.Label || value?.LocalizedLabels?.[0]?.Label || value?.Label?.UserLocalizedLabel?.Label || value?.Label?.LocalizedLabels?.[0]?.Label || undefined;
}

/** One page of records. Dataverse returns up to 5,000 rows per page for standard tables. */
export interface RecordPage {
    records: any[];
    /** The query matches more records than this page holds. */
    hasMore: boolean;
}

/**
 * Client for interacting with Dataverse using PPTB API
 */
export class DataverseClient {
    private connectionTarget: ToolBoxAPI.ConnectionTarget;

    constructor(connectionTarget: ToolBoxAPI.ConnectionTarget = "primary") {
        this.connectionTarget = connectionTarget;
    }

    /**
     * Fetch all entities from the environment (without fields)
     */
    async fetchAllEntities(): Promise<DataverseEntity[]> {
        try {
            const entities = await window.dataverseAPI.getAllEntitiesMetadata(
                ["DisplayName", "LogicalName", "SchemaName", "EntitySetName", "PrimaryIdAttribute", "PrimaryNameAttribute", "Description", "ObjectTypeCode"],
                this.connectionTarget,
            );

            return entities.value.map((entityMetadata: any) => ({
                logicalName: entityMetadata.LogicalName,
                displayName: extractLabel(entityMetadata.DisplayName) || entityMetadata.LogicalName,
                schemaName: entityMetadata.SchemaName || entityMetadata.LogicalName,
                entitySetName: entityMetadata.EntitySetName || undefined,
                primaryIdAttribute: entityMetadata.PrimaryIdAttribute || "",
                primaryNameAttribute: entityMetadata.PrimaryNameAttribute || "",
                description: extractLabel(entityMetadata.Description),
                objectTypeCode: entityMetadata.ObjectTypeCode,
                fields: [], // Fields will be loaded on demand
            }));
        } catch (error: any) {
            console.error("Failed to fetch entities:", error);
            throw new Error(`Failed to fetch entities: ${error.message}`);
        }
    }

    /**
     * Fetch fields for a specific entity
     */
    async fetchEntityFields(entityLogicalName: string): Promise<DataverseField[]> {
        try {
            const entityMetadata = await window.dataverseAPI.getEntityRelatedMetadata(
                entityLogicalName,
                "Attributes",
                ["LogicalName", "DisplayName", "SchemaName", "AttributeTypeName", "AttributeType", "IsPrimaryId", "IsPrimaryName", "RequiredLevel", "Description", "IsValidForRead", "AttributeOf"],
                this.connectionTarget,
            );

            const attributes = entityMetadata.value || [];

            // Get relationship metadata to find target entities for lookup fields
            let relationshipsMap: Map<string, string> = new Map();
            try {
                const relationships = await window.dataverseAPI.getEntityRelatedMetadata(
                    entityLogicalName,
                    "ManyToOneRelationships",
                    ["ReferencingAttribute", "ReferencedEntity"],
                    this.connectionTarget,
                );

                if (relationships.value) {
                    relationships.value.forEach((rel: any) => {
                        if (rel.ReferencingAttribute && rel.ReferencedEntity) {
                            relationshipsMap.set(rel.ReferencingAttribute, rel.ReferencedEntity);
                        }
                    });
                }
            } catch (relError) {
                console.warn("Could not fetch relationships for lookup targets:", relError);
            }

            // Filter out virtual attributes (IsValidForRead = false or has AttributeOf)
            return attributes
                .filter((attr: any) => {
                    // Exclude if not valid for read
                    if (attr.IsValidForRead === false) return false;
                    // Exclude if it's a virtual attribute (has AttributeOf property)
                    if (attr.AttributeOf) return false;
                    return true;
                })
                .map((attr: any) => {
                    const field: DataverseField = {
                        logicalName: attr.LogicalName,
                        displayName: extractLabel(attr.DisplayName) || attr.LogicalName,
                        schemaName: attr.SchemaName || attr.LogicalName,
                        type: attr.AttributeTypeName?.Value || attr.AttributeType || "Unknown",
                        attributeType: attr.AttributeType,
                        isPrimaryId: attr.IsPrimaryId || false,
                        isPrimaryName: attr.IsPrimaryName || false,
                        requiredLevel: attr.RequiredLevel?.Value,
                        description: extractLabel(attr.Description),
                    };

                    // Add targets array for lookup fields
                    if (attr.AttributeType === "Lookup" || attr.AttributeType === "Customer" || attr.AttributeType === "Owner") {
                        const targetEntity = relationshipsMap.get(attr.LogicalName);
                        if (targetEntity) {
                            field.targets = [targetEntity];
                        }
                    }

                    return field;
                });
        } catch (error: any) {
            console.error(`Failed to fetch fields for ${entityLogicalName}:`, error);
            throw new Error(`Failed to fetch fields for ${entityLogicalName}: ${error.message}`);
        }
    }

    /**
     * Query records from an entity
     */
    async queryRecords(entityLogicalName: string, selectFields: string[], filterQuery?: string, orderBy?: string): Promise<any[]> {
        return (await this.queryRecordPage(entityLogicalName, selectFields, filterQuery, orderBy)).records;
    }

    /**
     * Query the first page of records from an entity
     */
    async queryRecordPage(entityLogicalName: string, selectFields: string[], filterQuery?: string, orderBy?: string, entitySetName?: string): Promise<RecordPage> {
        try {
            const metadata = entitySetName ? null : await window.dataverseAPI.getEntityMetadata(entityLogicalName, true, ["EntitySetName"], this.connectionTarget);
            const resolvedEntitySetName = entitySetName || metadata?.EntitySetName;
            if (typeof resolvedEntitySetName !== "string" || !resolvedEntitySetName) {
                throw new Error(`Entity set name not found for ${entityLogicalName}`);
            }

            let query = `${resolvedEntitySetName}?$select=${selectFields.join(",")}`;

            if (filterQuery) {
                query += `&$filter=${filterQuery}`;
            }

            if (orderBy) {
                query += `&$orderby=${orderBy}`;
            }

            const response: Record<string, any> = await window.dataverseAPI.queryData(query, this.connectionTarget);
            return { records: response.value || [], hasMore: Boolean(response["@odata.nextLink"]) };
        } catch (error: any) {
            console.error(`Failed to query records from ${entityLogicalName}:`, error);
            throw new Error(`Failed to query records: ${error.message}`);
        }
    }

    /**
     * Query the first page of records using FetchXML
     */
    async queryRecordsWithFetchXml(fetchXml: string): Promise<RecordPage> {
        try {
            const response: Record<string, any> = await window.dataverseAPI.fetchXmlQuery(fetchXml, this.connectionTarget);
            return { records: response.value || [], hasMore: response["@Microsoft.Dynamics.CRM.morerecords"] === true };
        } catch (error: any) {
            console.error("Failed to query records with FetchXML:", error);
            throw new Error(`Failed to query records with FetchXML: ${error.message}`);
        }
    }

    /**
     * Create a record
     */
    async createRecord(entityLogicalName: string, recordData: any): Promise<string> {
        try {
            const response = await window.dataverseAPI.create(entityLogicalName, recordData, this.connectionTarget);

            // Extract ID from response
            return response.id;
        } catch (error: any) {
            console.error(`Failed to create record in ${entityLogicalName}:`, error);
            throw new Error(`Failed to create record: ${error.message}`);
        }
    }

    /**
     * Update a record
     */
    async updateRecord(entityLogicalName: string, recordId: string, recordData: any): Promise<void> {
        try {
            await window.dataverseAPI.update(entityLogicalName, recordId, recordData, this.connectionTarget);
        } catch (error: any) {
            console.error(`Failed to update record in ${entityLogicalName}:`, error);
            throw new Error(`Failed to update record: ${error.message}`);
        }
    }

    /**
     * Retrieve a record by ID
     */
    async retrieveRecord(entityLogicalName: string, recordId: string, selectFields: string[]): Promise<any> {
        try {
            const record = await window.dataverseAPI.retrieve(entityLogicalName, recordId, selectFields, this.connectionTarget);
            return record;
        } catch (error: any) {
            console.error(`Failed to retrieve record from ${entityLogicalName}:`, error);
            throw new Error(`Failed to retrieve record: ${error.message}`);
        }
    }

    /**
     * Upsert a record (update if exists, create if not)
     */
    async upsertRecord(entityLogicalName: string, recordId: string, recordData: any): Promise<string> {
        try {
            // Try to retrieve the record first to see if it exists
            try {
                await window.dataverseAPI.retrieve(entityLogicalName, recordId, [], this.connectionTarget);

                // Record exists, update it
                await window.dataverseAPI.update(entityLogicalName, recordId, recordData, this.connectionTarget);

                return recordId;
            } catch (retrieveError: any) {
                // Record doesn't exist, create it
                // Add the primary ID to the record data
                const entityMetadata = await window.dataverseAPI.getEntityMetadata(entityLogicalName, true, ["PrimaryIdAttribute"], this.connectionTarget);

                const primaryIdField = entityMetadata.PrimaryIdAttribute as string;
                const recordWithId = { ...recordData, [primaryIdField]: recordId };

                const response = await window.dataverseAPI.create(entityLogicalName, recordWithId, this.connectionTarget);

                return response.id || recordId;
            }
        } catch (error: any) {
            console.error(`Failed to upsert record in ${entityLogicalName}:`, error);
            throw new Error(`Failed to upsert record: ${error.message}`);
        }
    }

    /**
     * Delete a record
     */
    async deleteRecord(entityLogicalName: string, recordId: string): Promise<void> {
        try {
            await window.dataverseAPI.delete(entityLogicalName, recordId, this.connectionTarget);
        } catch (error: any) {
            console.error(`Failed to delete record in ${entityLogicalName}:`, error);
            throw new Error(`Failed to delete record: ${error.message}`);
        }
    }

    /**
     * Fetch users from the environment
     */
    async fetchUsers(): Promise<UserRecord[]> {
        try {
            return await this.queryRecords("systemuser", ["systemuserid", "fullname", "domainname", "internalemailaddress"], "isdisabled eq false", "fullname asc");
        } catch (error: any) {
            console.error("Failed to fetch users:", error);
            throw new Error(`Failed to fetch users: ${error.message}`);
        }
    }

    /**
     * Fetch teams from the environment
     */
    async fetchTeams(): Promise<TeamRecord[]> {
        try {
            return await this.queryRecords("team", ["teamid", "name", "teamtype"], undefined, "name asc");
        } catch (error: any) {
            console.error("Failed to fetch teams:", error);
            throw new Error(`Failed to fetch teams: ${error.message}`);
        }
    }

    /**
     * Fetch business units from the environment
     */
    async fetchBusinessUnits(): Promise<BusinessUnitRecord[]> {
        try {
            return await this.queryRecords("businessunit", ["businessunitid", "name"], undefined, "name asc");
        } catch (error: any) {
            console.error("Failed to fetch business units:", error);
            throw new Error(`Failed to fetch business units: ${error.message}`);
        }
    }
}
