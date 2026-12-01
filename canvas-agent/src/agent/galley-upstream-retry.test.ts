import assert from "node:assert/strict";
import test from "node:test";

import { __testing } from "./galley.js";

const { isUpstreamErrorAnswer } = __testing;

/**
 * Galley 把上游失败当成助手答复写进会话（实测 2026-12-01）：
 * - 400 反序列化失败（input 不匹配 ResponseInput）
 * - 429 限流
 * 这类答复既不是模型输出，也不能留在历史里（会让同一会话连续失败），
 * 所以桥接必须能认出来，好丢弃会话重试。
 */
test("识别 Galley 转述的上游 HTTP 400 答复", () => {
    const text =
        '!!!Error: HTTP 400: {"error":{"message":"Invalid JSON data: Failed to deserialize the JSON body into the target type: ' +
        'input: data did not match any variant of untagged enum ResponseInput at line 1 column 25089 (request id: 20261201085347811601884xkBsVg5c)",' +
        '"type":"invalid_request_error"}}';
    assert.equal(isUpstreamErrorAnswer(text), true);
});

test("识别 Galley 转述的上游 429 答复", () => {
    assert.equal(
        isUpstreamErrorAnswer('!!!Error: HTTP 429: {"error":{"message":"Upstream rate limit exceeded","type":"rate_limit_error"}}'),
        true,
    );
});

test("前置空白不影响识别", () => {
    assert.equal(isUpstreamErrorAnswer("\n  !!!Error: HTTP 500: boom"), true);
});

test("正常回答不被误判", () => {
    for (const text of [
        "已在画布上新建文本节点，内容为「隔离验证 Galley」。",
        "!!!Error 这个前缀只在开头且后跟冒号时才代表上游失败。",
        "总体结论：!!!Error 在这里只是说明文字。",
        "",
    ]) {
        assert.equal(isUpstreamErrorAnswer(text), false, `不应误判: ${text}`);
    }
});
