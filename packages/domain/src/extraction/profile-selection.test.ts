import { describe, expect, it } from "vitest";
import { MAX_PROFILE_SKILLS, cleanRole, roleKey, sameRole, selectPreferredRoles, selectSkills } from "./profile-selection.js";

describe("sameRole (QA: near-duplicate preferred roles)", () => {
  it.each([
    ["Senior Data Engineer", "Sr. Data Engineer", true],
    ["Senior Data Engineer", "Snr Data Engineer", true],
    ["Lead Data Engineer", "Data Engineer Lead", true],
    ["Data Engineer (Senior)", "Senior Data Engineer", true],
    ["Lead Data Architect (Contract)", "Lead Data Architect", true],
    ["Business & Data Analyst", "Business and Data Analyst", true],
    ["  senior DATA engineer ", "Senior Data Engineer", true],
    ["Data Engineer", "Senior Data Engineer", false],
    ["Data Engineer", "Data Architect", false],
    [".NET Developer", "Java Developer", false],
    ["", "", false],
  ])("%s ~ %s = %s", (a, b, expected) => {
    expect(sameRole(a, b)).toBe(expected);
  });

  it("keeps symbols that distinguish roles", () => {
    expect(roleKey("C# Developer")).not.toBe(roleKey("C Developer"));
  });
});

describe("cleanRole (employment type is not part of a title)", () => {
  it.each([
    ["Lead Data Architect (Contract)", "Lead Data Architect"],
    ["Data Architect (Fixed Term)", "Data Architect"],
    ["Data Engineer (Permanent)", "Data Engineer"],
    ["Data Engineer [Perm]", "Data Engineer"],
    ["Analyst (Contract, Outside IR35)", "Analyst"],
    ["Developer (Full-time)", "Developer"],
    ["Developer - Fixed Term", "Developer"],
    ["Developer – Contract", "Developer"],
    ["Architect, Outside IR35", "Architect"],
    ["Data Engineer | Contractor", "Data Engineer"],
    ["Interim Data Engineer (Interim)", "Interim Data Engineer"],
    ["Data Engineer (Azure)", "Data Engineer (Azure)"],
    ["Contract Manager", "Contract Manager"],
    ["Interim CFO", "Interim CFO"],
    ["Data Engineer - Azure", "Data Engineer - Azure"],
    ["  Data   Engineer ", "Data Engineer"],
  ])("%s -> %s", (raw, expected) => {
    expect(cleanRole(raw)).toBe(expected);
  });
});

describe("selectPreferredRoles", () => {
  it("keeps the extraction's recency order and skips the title and near-duplicates", () => {
    expect(
      selectPreferredRoles({
        title: "Lead Azure Data Engineer",
        existing: [],
        candidates: ["Azure Data Engineer Lead", "Senior Data Engineer", "Sr. Data Engineer", "Lead Data Engineer", "Data Engineer Lead", "Asset Manager"],
      }),
    ).toEqual(["Senior Data Engineer", "Lead Data Engineer", "Asset Manager"]);
  });

  it("never exceeds the limit counting roles already held", () => {
    expect(selectPreferredRoles({ title: "T", existing: ["Mine", "", ""], candidates: ["A", "B", "C"] })).toEqual(["A", "B"]);
    expect(selectPreferredRoles({ title: "T", existing: ["X", "Y", "Z"], candidates: ["A"] })).toEqual([]);
  });

  it("skips a candidate equal to an existing role", () => {
    expect(selectPreferredRoles({ title: "", existing: ["Sr Data Engineer"], candidates: ["Senior Data Engineer", "Data Architect"] })).toEqual(["Data Architect"]);
  });

  it("strips employment-type tags from suggestions", () => {
    expect(selectPreferredRoles({ title: "", existing: [], candidates: ["Data Architect (Contract)"] })).toEqual(["Data Architect"]);
  });

  it("ignores blanks", () => {
    expect(selectPreferredRoles({ title: "", existing: [], candidates: ["", "  "] })).toEqual([]);
  });
});

describe("selectSkills", () => {
  it("keeps order, removes case-insensitive repeats and commas", () => {
    expect(selectSkills(["Kafka", "AWS (EC2, S3)", "kafka", "  ", "Terraform"])).toEqual(["Kafka", "AWS (EC2 S3)", "Terraform"]);
  });

  it("is not capped at 20: a CV with 32 evidenced skills keeps all 32, in order", () => {
    const many = Array.from({ length: 32 }, (_, i) => `Skill${i + 1}`);
    const out = selectSkills(many);
    expect(out).toHaveLength(32);
    expect(out[0]).toBe("Skill1");
    expect(out[31]).toBe("Skill32");
  });

  it("stops at the documented payload limit, keeping the first (strongest) skills", () => {
    expect(MAX_PROFILE_SKILLS).toBe(60);
    const out = selectSkills(Array.from({ length: 80 }, (_, i) => `Skill${i + 1}`));
    expect(out).toHaveLength(60);
    expect(out[0]).toBe("Skill1");
    expect(out[59]).toBe("Skill60");
  });

  it.each([
    [["Postgres", "PostgreSQL", "postgresql"], ["PostgreSQL"]],
    [["MS SQL Server", "Microsoft SQL Server", "T-SQL"], ["SQL Server", "T-SQL"]],
    [["K8s", "Kubernetes"], ["Kubernetes"]],
    [["Amazon Web Services", "Terraform"], ["AWS", "Terraform"]],
    [["Apache Spark", "PySpark"], ["Spark", "PySpark"]],
  ])("folds aliases of the same technology: %j", (input, expected) => {
    expect(selectSkills(input)).toEqual(expected);
  });

  it("never adds a skill that was not in the input", () => {
    expect(selectSkills(["Snowflake"])).toEqual(["Snowflake"]);
  });

  it("honours an explicit cap", () => {
    expect(selectSkills(["a", "b", "c"], 2)).toEqual(["a", "b"]);
  });
});
