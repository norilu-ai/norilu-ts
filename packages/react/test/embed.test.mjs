import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";
import { JSDOM } from "jsdom";

const bundle = await readFile(new URL("../dist/embed.js", import.meta.url), "utf8");
async function eventually(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await setTimeout(10);
  }
  assert.ok(check(), "Browser state did not settle");
}
function browser(t, fetcher) {
  const dom = new JSDOM(
    "<!doctype html><html><head></head><body><main id='agent'></main></body></html>",
    { url: "https://customer.test", runScripts: "outside-only" },
  );
  const { window } = dom;
  Object.assign(window, {
    fetch: fetcher,
    Headers,
    Request,
    Response,
    AbortController,
    AbortSignal,
    TextDecoder,
    TextEncoder,
  });
  for (const key of ["localStorage", "sessionStorage"])
    Object.defineProperty(window, key, {
      get() {
        throw new Error("Credentials must stay in memory");
      },
    });
  window.eval(bundle);
  const mounted = [];
  t.after(() => {
    for (const handle of mounted) handle.unmount();
    window.close();
  });
  const mount = (options = {}) => {
    const handle = window.Norilu.mount({
      target: "#agent",
      getToken: async () => "nrl_bt_script_scoped",
      agentId: "def_assistant",
      mode: "inline",
      ...options,
    });
    mounted.push(handle);
    return handle;
  };
  return { window, document: window.document, mount };
}

test("standalone bundle mounts without host React, maps merged themes onto :host and loads fonts only in head", async (t) => {
  const requests = [];
  const font = "https://fonts.googleapis.com/css2?family=Inter";
  const { window, document, mount } = browser(t, async (url, init) => {
    requests.push({ url, ...init });
    return Response.json({
      colors: { accent: "#0f766e", background: "#eeeeee" },
      radius: { lg: 20 },
      typography: { fontStylesheetUrl: font },
    });
  });
  assert.equal(window.React, undefined);
  assert.match(window.Norilu.version, /^0\.2\./);
  mount({
    baseUrl: "https://app.norilu.test",
    theme: { colors: { accent: "#2563eb" }, radius: { md: 12 } },
  });
  await eventually(() =>
    document
      .querySelector("norilu-agent")
      ?.shadowRoot?.textContent.includes("--norilu-radius-lg:20px"),
  );
  const host = document.querySelector("norilu-agent");
  assert.equal(host.children.length, 0);
  assert.ok(host.shadowRoot.querySelector("textarea"));
  const rules = [...host.shadowRoot.querySelectorAll("style")]
    .map((style) => style.textContent)
    .join("\n");
  assert.match(rules, /:host\s*\{/);
  assert.match(rules, /--norilu-accent:#2563eb/);
  assert.match(rules, /--norilu-background:#eeeeee/);
  assert.match(rules, /--norilu-radius-md:12px/);
  assert.equal(host.shadowRoot.querySelector("link"), null);
  assert.equal(document.head.querySelector('link[rel="stylesheet"]').href, font);
  assert.equal(requests[0].url, "https://app.norilu.test/api/embed/v1/theme");
  assert.equal(requests[0].headers.get("authorization"), "Bearer nrl_bt_script_scoped");
  assert.equal(requests[0].credentials, "omit");
  assert.equal(requests[0].redirect, "error");
  assert.doesNotMatch(document.documentElement.outerHTML, /nrl_bt_script_scoped/);
});

test("unmount aborts the client, clears the custom element and never reuses a disposed token", async (t) => {
  const requests = [];
  const { document, mount } = browser(t, async (url, init) => {
    requests.push({ url, ...init });
    return Response.json({});
  });
  const first = mount();
  await eventually(() => requests.length === 1);
  const host = document.querySelector("norilu-agent");
  first.unmount();
  first.unmount();
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(host.shadowRoot.children.length, 0);
  document.body.append(host);
  await setTimeout(30);
  assert.equal(requests.length, 1, "Disconnected elements must require fresh options");
  mount({ getToken: async () => "nrl_bt_fresh_scope" });
  await eventually(() => requests.length === 2);
  assert.equal(requests[1].headers.get("authorization"), "Bearer nrl_bt_fresh_scope");
});

test("a token resolving after unmount cannot start a request", async (t) => {
  let finish;
  let calls = 0;
  const { mount } = browser(t, async () => {
    calls++;
    return Response.json({});
  });
  const handle = mount({
    getToken: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  await eventually(() => Boolean(finish));
  handle.unmount();
  finish("nrl_bt_late_secret");
  await setTimeout(30);
  assert.equal(calls, 0);
});

test("custom approvals element mounts with property credentials, disposes on removal, and rejects untrusted font URLs", async (t) => {
  const requests = [];
  const { window, document } = browser(t, async (url, init) => {
    requests.push({ url, ...init });
    return Response.json(
      url.endsWith("/theme")
        ? { typography: { fontStylesheetUrl: "https://evil.test/steal.css" } }
        : { data: [] },
    );
  });
  const host = document.createElement("norilu-approvals");
  host.options = {
    getToken: async () => "nrl_bt_reviewer",
    agentId: "def_assistant",
    mode: "inline",
  };
  document.body.append(host);
  await eventually(() => host.shadowRoot?.textContent.includes("No actions are waiting"));
  assert.equal(document.head.querySelector("link"), null);
  assert.equal(host.attributes.length, 0);
  host.remove();
  assert.equal(host.shadowRoot.children.length, 0);
  assert.ok(requests.every(({ signal }) => signal.aborted));
  assert.throws(
    () =>
      window.Norilu.mount({
        target: "#missing",
        getToken: async () => "nrl_bt_x",
        agentId: "def_x",
        mode: "inline",
      }),
    /target/,
  );
});

test("drawer mode creates a floating launcher and cleans up its approval refresh on unmount", async (t) => {
  const { document, mount } = browser(t, async (url) =>
    Response.json(url.endsWith("/theme") ? {} : { data: [] }),
  );
  const handle = mount({ target: document.body, mode: "drawer", approvals: true });
  await eventually(() =>
    document.querySelector("norilu-agent")?.shadowRoot?.querySelector(".nrl-launcher"),
  );
  const shadow = document.querySelector("norilu-agent").shadowRoot;
  shadow.querySelector(".nrl-launcher").click();
  await eventually(() => shadow.querySelector("textarea"));
  assert.equal(shadow.querySelector('[role="dialog"]').hidden, false);
  handle.unmount();
  assert.equal(shadow.children.length, 0);
});

test("workspace mode mounts the builder without an agent ID in Shadow DOM and disposes its scoped client", async (t) => {
  const requests = [];
  const agent = {
    id: "def_operator",
    name: "Operator assistant",
    instructions: "Help customers",
    version: 1,
    scope: "workspace",
    tools: [],
    approvalRequiredTools: [],
  };
  const { document, mount } = browser(t, async (url, init) => {
    requests.push({ url, ...init });
    return Response.json(url.endsWith("/agents") ? { data: [agent] } : {});
  });
  const handle = mount({
    mode: "workspace",
    agentId: undefined,
    allowCreate: true,
    availableTools: [{ name: "records.read", label: "Read records" }],
  });
  await eventually(() =>
    document.querySelector("norilu-agent")?.shadowRoot?.querySelector(".nrl-agent-select"),
  );
  const host = document.querySelector("norilu-agent");
  const shadow = host.shadowRoot;
  assert.equal(host.children.length, 0);
  assert.match(shadow.querySelector(".nrl-agent-list").textContent, /Operator assistant/);
  assert.ok(shadow.querySelector(".nrl-thread"));
  [...shadow.querySelectorAll("button")]
    .find((button) => button.textContent === "+ New agent")
    .click();
  await eventually(() => shadow.querySelector(".nrl-builder"));
  assert.match(shadow.querySelector(".nrl-builder").textContent, /Read records/);
  assert.ok(requests.some(({ url }) => url.endsWith("/api/embed/v1/agents")));
  assert.ok(
    requests.every(({ headers }) => headers.get("authorization") === "Bearer nrl_bt_script_scoped"),
  );
  handle.unmount();
  assert.equal(shadow.children.length, 0);
  assert.equal(document.querySelector("norilu-agent"), null);
  assert.ok(requests.every(({ signal }) => signal.aborted));
});

test("custom agent elements accept workspace properties while inline and drawer still require an agent ID", async (t) => {
  const { document, window } = browser(t, async (url) =>
    Response.json(url.endsWith("/agents") ? { data: [] } : {}),
  );
  for (const mode of ["inline", "drawer"])
    assert.throws(
      () => window.Norilu.mount({ mode, getToken: async () => "nrl_bt_test" }),
      /agentId/,
    );
  const host = document.createElement("norilu-agent");
  host.options = { mode: "workspace", allowCreate: true, getToken: async () => "nrl_bt_test" };
  document.body.append(host);
  await eventually(() => host.shadowRoot?.querySelector(".nrl-workspace"));
  assert.equal(host.attributes.length, 0);
  host.remove();
  assert.equal(host.shadowRoot.children.length, 0);
});
