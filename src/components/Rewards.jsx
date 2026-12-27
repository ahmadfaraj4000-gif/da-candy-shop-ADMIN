import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { makeFunctionReference } from "convex/server";
import {
  ScanLine,
  UserPlus,
  X,
  Check,
  Gift,
  ChevronRight,
  Search,
  ShoppingBag,
  Store,
} from "lucide-react";
import { useToast } from "./Toast.jsx";
import "./rewards.css";

const dashboard = makeFunctionReference("rewards:dashboard"),
  pickups = makeFunctionReference("rewards:pickups"),
  confirm = makeFunctionReference("rewards:confirm");
function Sheet({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="rw sheet"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
function Camera({ choose }) {
  const ref = useRef(null);
  const [message, setMessage] = useState("Starting camera…");
  useEffect(() => {
    let stopped = false,
      stream,
      timer;
    async function start() {
      try {
        const { default: decode } = await import("jsqr");
        if (stopped) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = ref.current;
        video.srcObject = stream;
        await video.play();
        if (stopped) return;
        setMessage("Center the member QR in the frame.");
        const canvas = document.createElement("canvas");
        const c = canvas.getContext("2d", { willReadFrequently: true });
        canvas.width = canvas.height = 540;
        timer = setInterval(() => {
          const w = video.videoWidth,
            h = video.videoHeight,
            s = Math.min(w, h);
          if (!s || stopped) return;
          c.drawImage(video, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 540, 540);
          const qr = decode(c.getImageData(0, 0, 540, 540).data, 540, 540);
          if (!qr) return;
          if (/^DCS-[A-F0-9]{16}$/.test(qr.data)) {
            clearInterval(timer);
            choose(qr.data);
          } else setMessage("Use the member card QR, not the sign-up code.");
        }, 180);
      } catch {
        setMessage(
          "Camera unavailable. Close this window and search by name or card code.",
        );
      }
    }
    start();
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <>
      <div className="viewfinder">
        <video ref={ref} playsInline muted />
      </div>
      <p role="status">{message}</p>
    </>
  );
}
function Steps({ credits }) {
  const ready = Math.floor(credits / 4);
  const filled = credits % 4;
  return (
    <>
      <div className="steps">
        {[1, 2, 3, 4].map((i) => (
          <b key={i} className={i <= filled ? "filled" : ""}>
            {i <= filled ? <Check /> : i === 4 ? <Gift /> : i}
          </b>
        ))}
      </div>
      <div className="line">
        <span>{filled} of 4 toward next</span>
        <strong>{ready} ready</strong>
      </div>
    </>
  );
}
const labels = {
  walkin: "Walk-in",
  pickup: "Online pickup",
  redeem: "Free Gram",
};
export default function Rewards({ adminToken }) {
  const [search, setSearch] = useState(""),
    [code, setCode] = useState(""),
    [modal, setModal] = useState(""),
    [orderSearch, setOrderSearch] = useState(""),
    [orderId, setOrder] = useState(""),
    [receipt, setReceipt] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState(null),
    [error, setError] = useState("");
  const data = useQuery(dashboard, { adminToken, search, code });
  const orders = useQuery(
    pickups,
    modal === "pickup" ? { adminToken, search: orderSearch } : "skip",
  );
  const apply = useMutation(confirm);
  const toast = useToast();
  const member = data?.current;
  function open(name) {
    if (busy) return;
    setError("");
    setOrder("");
    setReceipt("");
    setOrderSearch("");
    setModal(name);
    setPending(member);
  }
  function choose(value) {
    setCode(value);
    setSearch("");
    setModal("member");
  }
  const order = orders?.find((o) => o.id === orderId);
  async function submit() {
    if (busy || !pending) return;
    setBusy(true);
    setError("");
    try {
      const balance = await apply({
        adminToken,
        code: pending.code,
        revision: pending.revision,
        kind: modal,
        ...(modal === "pickup"
          ? { orderId }
          : modal === "walkin"
            ? { receipt }
            : {}),
      });
      toast.push(
        (modal === "redeem" ? "Free Gram redeemed" : "Purchase confirmed") +
          " · " +
          balance +
          " credits left",
      );
      setModal("member");
    } catch (e) {
      setError(
        typeof e.data === "string"
          ? e.data
          : "Unable to confirm. Check history before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  const isAction = Object.hasOwn(labels, modal);
  return (
    <div className="rw">
      <div className="line">
        <h1>Rewards</h1>
        <button onClick={() => open("join")}>
          <UserPlus size={18} />
          Enroll
        </button>
      </div>
      <div className="stats">
        {[
          ["Members", "total"],
          ["Purchases", "purchases"],
          ["Rewards ready", "ready"],
          ["Redeemed", "redeemed"],
        ].map(([label, k]) => (
          <div key={k}>
            {label}
            <b>{data?.[k] ?? "–"}</b>
          </div>
        ))}
      </div>
      <button className="go" onClick={() => open("scan")}>
        <ScanLine />
        Scan member card
      </button>
      <label className="find">
        <Search size={19} />
        <input
          placeholder="Search name or member code"
          aria-label="Search members"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <h2>{search ? "Search results" : "Recent members"}</h2>
      {data?.members.map((m) => (
        <button className="row" key={m.code} onClick={() => choose(m.code)}>
          <div>
            <b>{m.nickname}</b>
            <small>{m.code}</small>
          </div>
          <span>
            {m.credits >= 4
              ? Math.floor(m.credits / 4) + " ready"
              : m.credits + " / 4"}
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
      {data && !data.members.length && (
        <p>No members found. Use Enroll to show the sign-up code.</p>
      )}
      {modal === "join" && (
        <Sheet title="Join Rewards" close={() => open("")}>
          <img
            className="join"
            alt="Public enrollment QR"
            src={import.meta.env.BASE_URL + "rewards.svg"}
          />
          <p>
            Have the guest scan this code with their phone. No account needed.
          </p>
          <a
            href="https://dacandyshopllc.com/rewards/"
            target="_blank"
            rel="noreferrer"
          >
            dacandyshopllc.com/rewards/
          </a>
        </Sheet>
      )}
      {modal === "scan" && (
        <Sheet title="Scan member card" close={() => open("")}>
          <Camera choose={choose} />
          <button
            onClick={() => {
              open("");
              document.querySelector(".rw .find input").focus();
            }}
          >
            Enter code manually
          </button>
        </Sheet>
      )}
      {modal === "member" && (
        <Sheet
          title={member?.nickname || "Member lookup"}
          close={() => open("")}
        >
          {!data ? (
            <p>Looking up card…</p>
          ) : !member ? (
            <p>Card not found. Check the code and try again.</p>
          ) : (
            <>
              <small>{member.code}</small>
              <Steps credits={member.credits} />
              <div className="pair">
                <button onClick={() => open("walkin")}>
                  <Store size={19} />
                  Walk-in
                </button>
                <button onClick={() => open("pickup")}>
                  <ShoppingBag size={19} />
                  Online pickup
                </button>
              </div>
              {member.credits >= 4 && (
                <>
                  <button className="go" onClick={() => open("redeem")}>
                    <Gift />
                    Redeem Free Gram
                  </button>
                  <button onClick={() => open("")}>Save for later</button>
                </>
              )}
              <h3>Recent history</h3>
              {!data.events.length && <p>No purchases yet.</p>}
              {data.events.map((e) => (
                <div className="event" key={e._id}>
                  <b>
                    {labels[e.kind]} {e.reference}
                  </b>{" "}
                  · {e.kind === "redeem" ? "−4" : "+1"}
                  <small>
                    {new Date(e._creationTime).toLocaleString()} · {e.actor}
                  </small>
                </div>
              ))}
            </>
          )}
        </Sheet>
      )}
      {isAction && pending && (
        <Sheet
          title={modal === "redeem" ? "Redeem Free Gram?" : labels[modal]}
          close={() => open("member")}
        >
          <div className="person">
            <b>{pending.nickname}</b>
            <small>{pending.code}</small>
          </div>
          {modal === "walkin" && (
            <label>
              Unique receipt number
              <input
                maxLength={48}
                placeholder="Enter receipt ID"
                value={receipt}
                onChange={(e) => setReceipt(e.target.value)}
              />
            </label>
          )}
          {modal === "pickup" && (
            <>
              <input
                aria-label="Search paid orders"
                placeholder="Order number or name"
                value={orderSearch}
                onChange={(e) => {
                  setOrderSearch(e.target.value);
                  setOrder("");
                }}
              />
              <select
                aria-label="Paid pickup"
                value={orderId}
                onChange={(e) => setOrder(e.target.value)}
              >
                <option value="">
                  {orders?.length
                    ? "Choose paid order"
                    : orders
                      ? "No eligible orders"
                      : "Loading…"}
                </option>
                {orders?.map((o) => (
                  <option value={o.id} key={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              {order && <b>{order.label}</b>}
            </>
          )}
          <p>
            {modal === "redeem"
              ? "Use 4 credits. " +
                (pending.credits - 4) +
                " will remain. Confirm only when handing over the reward."
              : "Confirm this member’s paid purchase to add one credit."}
          </p>
          {error && <p role="alert">{error}</p>}
          <button
            className="go"
            disabled={
              busy ||
              (modal === "walkin" && !receipt.trim()) ||
              (modal === "pickup" && !order) ||
              pending.revision !== member?.revision
            }
            onClick={submit}
          >
            <Check />
            {busy
              ? "Saving…"
              : modal === "redeem"
                ? "Confirm redemption"
                : "Confirm purchase"}
          </button>
          {pending.revision !== member?.revision && !busy && (
            <p>Balance changed. Go back and review.</p>
          )}
          <button disabled={busy} onClick={() => open("member")}>
            Cancel
          </button>
        </Sheet>
      )}
    </div>
  );
}
