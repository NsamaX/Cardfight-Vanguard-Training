// Every scenario in content/scenarios/ (a board, actions, and what must hold after them) is played; see run.ts for the format
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { buildStart, type Scenario } from "./build";
import { play } from "./run";

const ROOT = join(import.meta.dirname, "../..");
const files = globSync("content/scenarios/**/*.yaml", { cwd: ROOT }).map((f) => f.replaceAll("\\", "/")).sort();

describe("scenarios", () => {
  it("there are scenarios", () => expect(files.length).toBeGreaterThan(0));
  for (const f of files) {
    const sc = parse(readFileSync(join(ROOT, f), "utf8")) as Scenario;
    it(`${f.replace("content/scenarios/", "")}: ${sc.title ?? ""}`, () => {
      expect(sc.play?.length, "a scenario test needs play: steps").toBeTruthy();
      expect(play(buildStart(sc).start, sc).failures).toEqual([]);
    });
  }
});
