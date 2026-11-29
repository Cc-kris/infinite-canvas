import assert from "node:assert/strict";
import { test } from "node:test";

import { defaultEffort, effortOptions, GALLEY_EFFORT_LEVELS, isClaudeEffortLevel, isEffortLevel, narrowEfforts, parseClaudeEffortLevels, sortLevels } from "./efforts.js";

test("parseClaudeEffortLevels 从 CLI 报错里取出合法枚举", () => {
    // claude --effort bogus 的真实报错片段（缩进与大小写保持原样）
    const raw = "error: option '--effort <level>' argument 'bogus' is invalid. Allowed choices are low, medium, high, max.";
    assert.deepEqual(parseClaudeEffortLevels(raw), ["low", "medium", "high", "max"]);
});

test("parseClaudeEffortLevels 兼容 Valid values 写法并对齐顺序", () => {
    assert.deepEqual(parseClaudeEffortLevels("Invalid argument. Valid values: max, high, low."), ["low", "high", "max"]);
});

test("parseClaudeEffortLevels 拿不到枚举时返回 null", () => {
    assert.equal(parseClaudeEffortLevels("claude: command not found"), null);
});

test("isEffortLevel 只认画布侧定义的档位", () => {
    assert.equal(isEffortLevel("high"), true);
    assert.equal(isEffortLevel("HIGH"), false);
    assert.equal(isEffortLevel(undefined), false);
    assert.equal(isEffortLevel("bogus"), false);
});

test("isClaudeEffortLevel 不含 ultra（Claude CLI 没有这个档）", () => {
    assert.equal(isClaudeEffortLevel("max"), true);
    assert.equal(isClaudeEffortLevel("ultra"), false);
});

test("narrowEfforts 收窄到目标白名单并保持顺序", () => {
    assert.deepEqual(narrowEfforts(["minimal", "low", "medium", "high", "xhigh", "max"], ["low", "medium", "high", "max"]), ["low", "medium", "high", "max"]);
    // 两套集合完全不重叠时退回候选，避免前端拿不到任何档位
    assert.deepEqual(narrowEfforts([], ["low", "medium"]), ["low", "medium"]);
    assert.deepEqual(narrowEfforts(["max"], ["low", "medium"]), ["low", "medium"]);
});

test("sortLevels 去重并按强弱排序", () => {
    assert.deepEqual(sortLevels(["max", "low", "high", "low"]), ["low", "high", "max"]);
});

test("effortOptions 每个档位都带描述", () => {
    const options = effortOptions(GALLEY_EFFORT_LEVELS);
    assert.equal(options.length, GALLEY_EFFORT_LEVELS.length);
    assert.ok(options.every((item) => typeof item.description === "string" && item.description.length > 0));
    assert.deepEqual(options.map((item) => item.reasoningEffort), GALLEY_EFFORT_LEVELS);
});

test("GALLEY_EFFORT_LEVELS 与 GA slash 的合法值一致（不含 max / none）", () => {
    // mykey_template.py: reasoning_effort 合法值 none/minimal/low/medium/high/xhigh
    assert.deepEqual(GALLEY_EFFORT_LEVELS, ["minimal", "low", "medium", "high", "xhigh"]);
    assert.equal(GALLEY_EFFORT_LEVELS.includes("max"), false);
});

test("defaultEffort 优先给首选档，缺失时退回最接近的档", () => {
    assert.equal(defaultEffort(["low", "medium", "high"], "high"), "high");
    assert.equal(defaultEffort(["low", "medium", "high"], "ultra" as never), "medium");
    assert.equal(defaultEffort(["low", "max"]), "low");
    assert.equal(defaultEffort([]), "medium");
});
