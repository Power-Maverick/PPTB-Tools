import { afterEach, expect, test, vi } from "vitest";
import { DataverseClient } from "../src/utils/DataverseClient";

afterEach(() => vi.unstubAllGlobals());

const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ accountid: String(index) }));

test("the OData query loads every record of the page, not just 100", async () => {
    const queryData = vi.fn(async () => ({ value: rows(150) }));
    vi.stubGlobal("window", { dataverseAPI: { queryData } });

    const page = await new DataverseClient(0).queryRecordPage("account", ["accountid"], "statecode eq 0", undefined, "accounts");

    expect(queryData).toHaveBeenCalledWith("accounts?$select=accountid&$filter=statecode eq 0", 0);
    expect(page.records).toHaveLength(150);
    expect(page.hasMore).toBe(false);
});

test("OData reports that more records match", async () => {
    vi.stubGlobal("window", { dataverseAPI: { queryData: vi.fn(async () => ({ value: rows(2), "@odata.nextLink": "https://contoso.example/next" })) } });
    await expect(new DataverseClient(0).queryRecordPage("account", ["accountid"], undefined, undefined, "accounts")).resolves.toMatchObject({ hasMore: true });
});

test.each([[true], [false], [undefined]])("FetchXML with morerecords %s", async (more) => {
    vi.stubGlobal("window", { dataverseAPI: { fetchXmlQuery: vi.fn(async () => ({ value: rows(2), "@Microsoft.Dynamics.CRM.morerecords": more })) } });
    await expect(new DataverseClient(0).queryRecordsWithFetchXml("<fetch/>")).resolves.toEqual({ records: rows(2), hasMore: more === true });
});
