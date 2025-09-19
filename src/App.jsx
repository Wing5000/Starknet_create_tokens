
import React, { useEffect, useMemo, useRef, useState } from "react";

// MintX — Front‑only React prototype (no blockchain calls)
// • Mobile‑first, responsive
// • Tailwind classes for styling
// • Wallet connect is mocked (Braavos/Argent)
// • Validation, image upload, fee skeleton, transaction states, success/error

// Helpers
const shortAddr = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
const isStarkAddr = (a) => /^0x[0-9a-fA-F]{1,64}$/.test(a || "");
const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
const formatNumber = (v) => {
  if (v === "" || v === null || v === undefined) return "";
  const num = Number(String(v).replaceAll(",", ""));
  if (Number.isNaN(num)) return "";
  return num.toLocaleString(undefined, { maximumFractionDigits: 0 });
};

const voyagerUrl = (network, address) => {
  const base = network === "mainnet" ? "https://voyager.online" : "https://sepolia.voyager.online";
  return `${base}/contract/${address}`;
};

const defaultDraft = {
  name: "",
  symbol: "",
  decimals: 18,
  supply: "",
  imageDataUrl: "",
  owner: "",
  fixed: true,
  mintAuthority: "",
  note: "",
  network: "mainnet",
};

export default function MintX() {
  const [connected, setConnected] = useState(false);
  const [walletType, setWalletType] = useState(/** @type {"Braavos"|"Argent"|null} */(null));
  const [address, setAddress] = useState("");
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [draft, setDraft] = useState(() => {
    try {
      const raw = localStorage.getItem("mintx_draft_v1");
      return raw ? { ...defaultDraft, ...JSON.parse(raw) } : defaultDraft;
    } catch {
      return defaultDraft;
    }
  });
  const [fee, setFee] = useState(/** @type {null|{amount:string, currency:string}} */(null));
  const [feeLoading, setFeeLoading] = useState(false);
  const [ackImmutable, setAckImmutable] = useState(false);
  const [txState, setTxState] = useState(/** @type {null|"preparing"|"wallet"|"onchain"|"success"|"error"} */(null));
  const [txError, setTxError] = useState("");
  const [deployedAddress, setDeployedAddress] = useState("");
  const fileInputRef = useRef(null);

  // Persist draft
  useEffect(() => {
    localStorage.setItem("mintx_draft_v1", JSON.stringify(draft));
  }, [draft]);

  // Auto‑set owner when wallet connects
  useEffect(() => {
    if (connected && isStarkAddr(address) && !draft.owner) {
      setDraft((d) => ({ ...d, owner: address }));
    }
  }, [connected, address]);

  // Fee estimation (mock with debounce)
  useEffect(() => {
    setFeeLoading(true);
    setFee(null);
    const t = setTimeout(() => {
      // simple pseudo estimate based on contract size heuristics
      const base = draft.fixed ? 0.0032 : 0.0041; // STRK (mock)
      const imgCost = draft.imageDataUrl ? 0.0001 : 0;
      const netAdj = draft.network === "mainnet" ? 1 : 0.6;
      const est = (base + imgCost) * netAdj;
      setFee({ amount: est.toFixed(4), currency: "STRK (est.)" });
      setFeeLoading(false);
    }, 600);
    return () => clearTimeout(t);
  }, [draft.fixed, draft.imageDataUrl, draft.network, draft.decimals, draft.symbol, draft.name]);

  const symbolValid = /^[A-Z]{3,6}$/.test(draft.symbol || "");
  const nameValid = (draft.name || "").trim().length >= 1 && (draft.name || "").trim().length <= 64;
  const decimalsValid = Number.isInteger(Number(draft.decimals)) && Number(draft.decimals) >= 0 && Number(draft.decimals) <= 18;
  const supplyNumber = Number(String(draft.supply).replaceAll(",", ""));
  const supplyValid = Number.isFinite(supplyNumber) && supplyNumber > 0 && supplyNumber <= 1e12;
  const ownerValid = isStarkAddr(draft.owner || address || "");
  const mintAuthorityValid = draft.fixed || isStarkAddr(draft.mintAuthority || "");
  const immutableAckValid = draft.fixed ? ackImmutable : true;
  const formValid = nameValid && symbolValid && decimalsValid && supplyValid && ownerValid && mintAuthorityValid;

  const onPickImage = (file) => {
    if (!file) return;
    if (!/(png|svg)$/i.test(file.name)) {
      alert("Unsupported file type. Use PNG or SVG.");
      return;
    }
    if (file.size > 1_000_000) {
      alert("Max 1MB. Try a smaller file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setDraft((d) => ({ ...d, imageDataUrl: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  const onDrop = (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    onPickImage(f);
  };

  const startMockDeploy = async () => {
    setTxError("");
    setTxState("preparing");
    await sleep(800);
    setTxState("wallet");
    await sleep(900);
    if (!connected) {
      setTxState("error");
      setTxError("Wallet not connected. Please connect Braavos or Argent and try again.");
      return;
    }
    setTxState("onchain");
    await sleep(1400);
    // success mock: generate pseudo address from inputs
    const pseudo =
      "0x" +
      Math.abs(hashCode(`${draft.name}|${draft.symbol}|${draft.decimals}|${draft.supply}|${address}|${draft.fixed}`))
        .toString(16)
        .padStart(8, "0") +
      Math.random().toString(16).slice(2, 18);
    setDeployedAddress(pseudo);
    setTxState("success");
  };

  const resetAll = () => {
    setDraft(defaultDraft);
    setAckImmutable(false);
    setDeployedAddress("");
    setTxState(null);
  };

  const canDeploy = connected && formValid && immutableAckValid;

  return (
    <div className="min-h-screen bg-neutral-950 text-gray-100">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-24">
        <Header
          network={draft.network}
          onNetworkChange={(n) => setDraft((d) => ({ ...d, network: n }))}
          connected={connected}
          address={address}
          onConnect={() => setShowWalletModal(true)}
          onDisconnect={() => {
            setConnected(false);
            setAddress("");
            setWalletType(null);
          }}
        />

        {/* Wrong network banner example (mock) — show if user selects testnet, just to demo */}
        {draft.network === "testnet" && (
          <div className="mt-3 rounded-xl border border-purple-800 bg-purple-950/30 px-4 py-3 text-sm text-purple-300">
            You’re on <b>Sepolia Testnet</b>. Switch to <button className="underline hover:opacity-80" onClick={() => setDraft((d) => ({ ...d, network: "mainnet" }))}>Mainnet</button> to deploy live tokens.
          </div>
        )}

        <Hero />

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <Card title="Token Setup">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Token Name" required error={!nameValid && draft.name !== "" ? "Enter 1–64 characters." : undefined}>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                    className={inputCls(!nameValid && draft.name !== "")}
                    placeholder="Tubbly Token"
                  />
                </Field>
                <Field label="Symbol" helper="3–6 uppercase letters" required error={!symbolValid && draft.symbol !== "" ? "Symbol must be 3–6 A–Z." : undefined}>
                  <input
                    value={draft.symbol}
                    onChange={(e) => setDraft((d) => ({ ...d, symbol: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") }))}
                    className={inputCls(!symbolValid && draft.symbol !== "")}
                    placeholder="TUB"
                    maxLength={6}
                  />
                </Field>
                <Field label="Decimals" helper="Usually 18 on EVM‑like tokens" error={!decimalsValid ? "0–18." : undefined}>
                  <input
                    type="number"
                    value={draft.decimals}
                    onChange={(e) => setDraft((d) => ({ ...d, decimals: clamp(Number(e.target.value || 0), 0, 18) }))}
                    className={inputCls(!decimalsValid)}
                    min={0}
                    max={18}
                  />
                </Field>
                <Field label="Total Supply (X)" helper="e.g., 1,000,000" required error={!supplyValid && String(draft.supply).length ? "Enter a positive number ≤ 1,000,000,000,000." : undefined}>
                  <input
                    inputMode="numeric"
                    value={draft.supply}
                    onChange={(e) => setDraft((d) => ({ ...d, supply: e.target.value.replace(/[^0-9,]/g, "") }))}
                    onBlur={() => setDraft((d) => ({ ...d, supply: formatNumber(d.supply) }))}
                    className={inputCls(!supplyValid && String(draft.supply).length > 0)}
                    placeholder="1,000,000"
                  />
                </Field>
              </div>

              {/* Upload */}
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Image Upload" helper="Square image, 512×512+, PNG/SVG.">
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={onDrop}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-neutral-700 bg-neutral-800 p-3 sm:p-4"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-16 w-16 overflow-hidden rounded-full border border-neutral-700 bg-neutral-900">
                        {draft.imageDataUrl ? (
                          <img src={draft.imageDataUrl} alt="preview" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-xs text-gray-400">No image</div>
                        )}
                      </div>
                      <div className="text-sm text-gray-400">
                        Drag & drop or <button className="underline" onClick={() => fileInputRef.current?.click()}>browse</button>
                        <div className="text-xs text-gray-400">PNG or SVG, max 1MB.</div>
                      </div>
                    </div>
                    {draft.imageDataUrl && (
                      <button
                        className="rounded-lg border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800/70"
                        onClick={() => setDraft((d) => ({ ...d, imageDataUrl: "" }))}
                      >Remove</button>
                    )}
                    <input ref={fileInputRef} type="file" accept=".png,.svg" className="hidden" onChange={(e) => onPickImage(e.target.files?.[0] || null)} />
                  </div>
                </Field>
                <Field label="Live Token Preview">
                  <TokenPreview d={draft} />
                </Field>
              </div>
            </Card>

            {/* Advanced */}
            <Accordion title="Advanced Options">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Owner address" helper="Defaults to connected wallet" error={!ownerValid && (draft.owner || connected) ? "Enter a valid 0x… address." : undefined}>
                  <input
                    value={draft.owner || address}
                    onChange={(e) => setDraft((d) => ({ ...d, owner: e.target.value }))}
                    className={inputCls(!ownerValid && (draft.owner || connected))}
                    placeholder="0xabc…"
                  />
                </Field>
                <Field label="Minting policy">
                  <div className="flex items-center gap-3">
                    <Toggle
                      checked={draft.fixed}
                      onChange={(v) => setDraft((d) => ({ ...d, fixed: v }))}
                      labelLeft="Mintable"
                      labelRight="Fixed supply"
                    />
                  </div>
                  {!draft.fixed && (
                    <div className="mt-3">
                      <label className="mb-1 block text-sm font-medium">Mint authority address</label>
                      <input
                        value={draft.mintAuthority}
                        onChange={(e) => setDraft((d) => ({ ...d, mintAuthority: e.target.value }))}
                        className={inputCls(!mintAuthorityValid)}
                        placeholder="0x…"
                      />
                      {!mintAuthorityValid && <p className="mt-1 text-xs text-red-600">Enter a valid 0x… address.</p>}
                    </div>
                  )}
                </Field>
                <Field label="Optional metadata note" helper="Not on‑chain; used only for UX.">
                  <textarea
                    value={draft.note}
                    onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value.slice(0, 140) }))}
                    rows={3}
                    className="w-full rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm outline-none ring-0 placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
                    placeholder="Short note for your dashboard (max 140 chars)."
                  />
                </Field>
              </div>
            </Accordion>

            {/* Review & Fees */}
            <Card title="Review & Fees">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <KV label="Network">
                  <Badge tone={draft.network === "mainnet" ? "green" : "purple"}>
                    {draft.network === "mainnet" ? "Starknet Mainnet" : "Sepolia Testnet"}
                  </Badge>
                </KV>
                <KV label="Estimated fee">
                  {feeLoading ? (
                    <Skeleton className="h-5 w-24" />
                  ) : (
                    <span className="font-medium">{fee?.amount} {fee?.currency}</span>
                  )}
                  <div className="text-xs text-gray-400">Fees fluctuate based on network conditions.</div>
                </KV>
                <KV label="Contract size">
                  <span className="text-gray-300">Standard token (optimized)</span>
                  <div className="text-xs text-gray-400">Includes mint logic {draft.fixed ? "(fixed)" : "(mintable)"}.</div>
                </KV>
              </div>

              {draft.fixed && (
                <label className="mt-4 flex items-start gap-3">
                  <input type="checkbox" className="mt-1 h-4 w-4" checked={ackImmutable} onChange={(e) => setAckImmutable(e.target.checked)} />
                  <span className="text-sm text-gray-300">I understand this will deploy an <b>immutable</b> contract with fixed supply.</span>
                </label>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  className={
                    "inline-flex items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-sm " +
                    (canDeploy ? "bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200" : "bg-blue-300 cursor-not-allowed")
                  }
                  disabled={!canDeploy}
                  onClick={startMockDeploy}
                >
                  Deploy Contract
                </button>
                <button
                  className="rounded-xl border border-neutral-700 px-4 py-3 text-sm text-gray-300 hover:bg-neutral-800"
                  onClick={() => alert("Draft saved locally.")}
                >
                  Save draft locally
                </button>
                {!connected && <span className="text-sm text-gray-400">Connect a Starknet wallet to continue.</span>}
              </div>
            </Card>
          </div>
        </div>

        {/* Transaction sheet */}
        {txState && (
          <TxSheet
            state={txState}
            error={txError}
            onClose={() => setTxState(null)}
            onReset={resetAll}
            successAddress={deployedAddress}
            network={draft.network}
          />
        )}

        {/* Wallet Modal */}
        {showWalletModal && (
          <Modal onClose={() => setShowWalletModal(false)} title="Connect Wallet">
            <div className="space-y-3">
              <WalletCard
                name="Braavos"
                onClick={() => {
                  setWalletType("Braavos");
                  // Mock a random address
                  const mock = "0x" + Math.random().toString(16).slice(2).padEnd(62, "a");
                  setAddress(mock);
                  setConnected(true);
                  setShowWalletModal(false);
                }}
              />
              <WalletCard
                name="Argent"
                onClick={() => {
                  setWalletType("Argent");
                  const mock = "0x" + Math.random().toString(16).slice(2).padEnd(62, "b");
                  setAddress(mock);
                  setConnected(true);
                  setShowWalletModal(false);
                }}
              />
              <p className="pt-1 text-xs text-gray-400">We never store your keys. You’ll confirm all actions in your wallet.</p>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}

function Header({ network, onNetworkChange, connected, address, onConnect, onDisconnect }) {
  return (
    <header className="flex items-center justify-between gap-4 py-4">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-blue-600 px-3 py-2 text-sm font-bold text-white">MintX</div>
        <div className="hidden text-sm text-gray-400 sm:block">Create your Starknet Token</div>
      </div>
      <div className="flex items-center gap-2 sm:gap-3">
        <NetworkSwitcher value={network} onChange={onNetworkChange} />
        {connected ? (
          <div className="flex items-center gap-2 rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2">
            <Identicon seed={address} />
            <span className="text-sm font-medium">{shortAddr(address)}</span>
            <button className="text-xs text-blue-600 underline" onClick={() => navigator.clipboard.writeText(address)}>Copy</button>
            <button className="text-xs text-gray-400 underline" onClick={onDisconnect}>Disconnect</button>
          </div>
        ) : (
          <button
            onClick={onConnect}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
          >
            Connect Wallet
          </button>
        )}
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="mt-6 rounded-2xl border border-neutral-700 bg-neutral-900 p-5 sm:p-6">
      <h1 className="text-2xl font-bold">Create your Starknet Token</h1>
      <p className="mt-1 text-gray-400">Name it, set supply, upload an image, deploy in minutes.</p>
      <p className="mt-2 text-sm text-gray-400">You’ll review fees before confirming.</p>
    </section>
  );
}

function Card({ title, tight, children }) {
  return (
    <section className={"rounded-2xl border border-neutral-700 bg-neutral-900 " + (tight ? "p-4" : "p-5 sm:p-6") }>
      {title && <h2 className="mb-4 text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

function Field({ label, helper, required, error, children }) {
  return (
    <label className="block">
      <div className="mb-1 flex items-center gap-2 text-sm font-medium">
        <span>{label}</span>
        {required && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-600">Required</span>}
      </div>
      {children}
      {helper && <div className="mt-1 text-xs text-gray-400">{helper}</div>}
      {error && <div className="mt-1 text-xs text-red-600">{error}</div>}
    </label>
  );
}

function inputCls(error) {
  return (
    "w-full rounded-xl border bg-neutral-900 px-3 py-2 text-sm outline-none ring-0 placeholder:text-gray-400 " +
    (error ? "border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/30" : "border-neutral-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-200")
  );
}

function Accordion({ title, children }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-2xl border border-neutral-700 bg-neutral-900 p-4">
      <button className="flex w-full items-center justify-between" onClick={() => setOpen((v) => !v)}>
        <h3 className="text-base font-semibold">{title}</h3>
        <span className="text-gray-400">{open ? "▴" : "▾"}</span>
      </button>
      <div className={`grid overflow-hidden transition-all duration-200 ${open ? "mt-4 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-70"}`}>
        <div className="min-h-0">{children}</div>
      </div>
    </section>
  );
}

function Badge({ tone = "gray", children }) {
  const tones = {
    gray: "bg-neutral-800/70 text-gray-300 border-neutral-700",
    green: "bg-green-50 text-green-400 border-green-200",
    purple: "bg-purple-950/30 text-purple-700 border-purple-800",
    blue: "bg-blue-50 text-blue-700 border-blue-200",
  };
  return <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${tones[tone]}`}>{children}</span>;
}

function NetworkSwitcher({ value, onChange }) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-neutral-700 bg-neutral-900 p-1 text-sm">
      <button
        className={`rounded-lg px-3 py-1.5 ${value === "mainnet" ? "bg-green-600 text-white" : "text-gray-300 hover:bg-neutral-800/70"}`}
        onClick={() => onChange("mainnet")}
      >
        Mainnet
      </button>
      <button
        className={`rounded-lg px-3 py-1.5 ${value === "testnet" ? "bg-purple-600 text-white" : "text-gray-300 hover:bg-neutral-800/70"}`}
        onClick={() => onChange("testnet")}
      >
        Testnet
      </button>
    </div>
  );
}

function KV({ label, children }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-gray-400">{label}</div>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function TokenPreview({ d, large }) {
  const supplyPretty = useMemo(() => formatNumber(d.supply), [d.supply]);
  return (
    <div className={`flex items-center gap-3 rounded-xl border border-neutral-700 bg-neutral-800 ${large ? "p-4" : "p-3"}`}>
      <div className={`overflow-hidden rounded-full border border-neutral-700 bg-neutral-900 ${large ? "h-20 w-20" : "h-16 w-16"}`}>
        {d.imageDataUrl ? (
          <img src={d.imageDataUrl} alt="token" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-gray-400">No image</div>
        )}
      </div>
      <div>
        <div className="text-sm text-gray-400">Preview</div>
        <div className="text-base font-semibold">{d.name || "Token Name"} <span className="ml-2 rounded bg-neutral-700 px-1.5 py-0.5 text-xs">{d.symbol || "SYMB"}</span></div>
        <div className="text-sm text-gray-400">Decimals: <b>{d.decimals}</b></div>
        <div className="text-sm text-gray-300">Supply: <b>{supplyPretty || "—"}</b></div>
        <div className="mt-1"><Badge tone={d.fixed ? "green" : "blue"}>{d.fixed ? "Fixed Supply" : "Mintable"}</Badge></div>
      </div>
    </div>
  );
}

function Toggle({ checked, onChange, labelLeft = "Off", labelRight = "On" }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={`text-gray-400 ${!checked ? "font-semibold" : ""}`}>{labelLeft}</span>
      <button
        onClick={() => onChange(!checked)}
        className={`h-6 w-11 rounded-full transition-colors ${checked ? "bg-blue-600" : "bg-neutral-600"}`}
        aria-pressed={checked}
      >
        <span className={`block h-5 w-5 translate-x-0 rounded-full bg-neutral-900 shadow transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`}></span>
      </button>
      <span className={`text-gray-400 ${checked ? "font-semibold" : ""}`}>{labelRight}</span>
    </div>
  );
}

function Skeleton({ className = "h-4 w-20" }) {
  return <div className={`animate-pulse rounded bg-neutral-700 ${className}`}></div>;
}

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="z-10 w-full max-w-md rounded-t-2xl bg-neutral-900 p-5 sm:rounded-2xl sm:p-6">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button className="text-gray-400 hover:text-gray-300" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function WalletCard({ name, onClick }) {
  return (
    <button onClick={onClick} className="flex w-full items-center justify-between rounded-xl border border-neutral-700 bg-neutral-800 p-4 hover:bg-neutral-800/70">
      <div className="flex items-center gap-3">
        <div className="h-8 w-8 rounded-lg bg-neutral-700"></div>
        <div className="text-left">
          <div className="font-medium">{name}</div>
          <div className="text-xs text-gray-400">Connect with {name}</div>
        </div>
      </div>
      <span>→</span>
    </button>
  );
}

function TxSheet({ state, error, onClose, onReset, successAddress, network }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-3xl rounded-t-2xl border border-neutral-700 bg-neutral-900 p-5 shadow-2xl sm:bottom-auto sm:top-20 sm:rounded-2xl">
      {state === "preparing" && <TxStep title="Preparing transaction" subtitle="Building calldata, estimating fee…" step={1} />}
      {state === "wallet" && <TxStep title="Wallet confirmation" subtitle="Confirm in your Braavos/Argent wallet…" step={2} />}
      {state === "onchain" && <TxStep title="On‑chain confirmation" subtitle="Waiting for finality…" step={3} />}
      {state === "success" && (
        <div>
          <div className="flex items-center gap-2 text-green-400"><span className="text-xl">✓</span><h3 className="text-lg font-semibold">Token deployed!</h3></div>
          <div className="mt-3 rounded-xl border border-neutral-700 bg-neutral-800 p-3">
            <div className="text-xs uppercase text-gray-400">Contract address</div>
            <div className="mt-1 flex items-center gap-2">
              <code className="rounded bg-neutral-900 px-2 py-1 text-sm">{shortAddr(successAddress)}</code>
              <button className="text-sm text-blue-600 underline" onClick={() => navigator.clipboard.writeText(successAddress)}>Copy</button>
              <a className="text-sm text-blue-600 underline" href={voyagerUrl(network, successAddress)} target="_blank" rel="noreferrer">View on Voyager ↗</a>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button className="rounded-xl border border-neutral-700 px-4 py-2 text-sm hover:bg-neutral-800">Add token to wallet</button>
            <button className="rounded-xl border border-neutral-700 px-4 py-2 text-sm hover:bg-neutral-800" onClick={() => navigator.share ? navigator.share({ title: "My Starknet token", url: window.location.href }).catch(() => {}) : navigator.clipboard.writeText(window.location.href)}>Share</button>
            <button className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Start Mint</button>
            <button className="ml-auto rounded-xl px-4 py-2 text-sm text-gray-300 underline" onClick={onReset}>Create another</button>
          </div>
        </div>
      )}
      {state === "error" && (
        <div>
          <div className="flex items-center gap-2 text-red-400"><span className="text-xl">⚠</span><h3 className="text-lg font-semibold">Something went wrong</h3></div>
          <p className="mt-2 text-sm text-gray-300">{error || "Unknown error. Please try again."}</p>
          <details className="mt-2 rounded-lg border border-neutral-700 bg-neutral-800 p-3 text-sm">
            <summary className="cursor-pointer">View raw error</summary>
            <pre className="mt-2 whitespace-pre-wrap text-xs text-gray-400">{error || "No details"}</pre>
          </details>
          <div className="mt-4 flex items-center gap-3">
            <button className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700" onClick={onClose}>Retry</button>
            <button className="rounded-xl border border-neutral-700 px-4 py-2 text-sm hover:bg-neutral-800" onClick={() => onClose()}>Edit details</button>
          </div>
        </div>
      )}
    </div>
  );
}

function TxStep({ title, subtitle, step }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1 text-sm text-gray-400">
          <StepDot filled={step >= 1} />
          <span>Preparing</span>
          <StepConnector />
          <StepDot filled={step >= 2} />
          <span>Wallet</span>
          <StepConnector />
          <StepDot filled={step >= 3} />
          <span>On‑chain</span>
        </div>
      </div>
      <h3 className="mt-3 text-lg font-semibold">{title}</h3>
      <p className="text-sm text-gray-400">{subtitle}</p>
      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-neutral-700">
        <div className="h-full bg-blue-600" style={{ width: `${step * 33}%` }} />
      </div>
    </div>
  );
}

function StepDot({ filled }) {
  return <span className={`inline-block h-2.5 w-2.5 rounded-full ${filled ? "bg-blue-600" : "bg-neutral-600"}`}></span>;
}
function StepConnector() {
  return <span className="mx-1 inline-block h-0.5 w-6 bg-neutral-600" />;
}

function Identicon({ seed }) {
  const letter = (seed || "").replace("0x", "").slice(0, 2).toUpperCase() || "??";
  return (
    <div className="flex h-6 w-6 items-center justify-center rounded-md bg-neutral-700 text-[10px] font-bold text-gray-300">{letter}</div>
  );
}

// Utils
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function hashCode(str) {
  let h = 0, i, chr;
  if (str.length === 0) return h;
  for (i = 0; i < str.length; i++) { chr = str.charCodeAt(i); h = (h << 5) - h + chr; h |= 0; }
  return h;
}

