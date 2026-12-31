import qrcode from "qrcode-generator";
import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { makeFunctionReference } from "convex/server";
import {
  ScanLine,
  UserPlus,
  X,
  Check,
  Gift,
  Trash2,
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
          "Camera unavailable. Close this window and search by name, phone or card code.",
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
  const ready = Math.floor(credits / 10);
  const filled = credits && credits % 10 === 0 ? 10 : credits % 10;
  return (
    <>
      <div className="steps">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((i) => (
          <b key={i} className={i <= filled ? "filled" : ""}>
            {i <= filled ? <Check /> : i === 10 ? <Gift /> : i}
          </b>
        ))}
      </div>
      <div className="line">
        <span>
          {filled === 10 ? "10 of 10 complete" : filled + " of 10 toward next"}
        </span>
        <strong>{ready} ready</strong>
      </div>
    </>
  );
}
const management = makeFunctionReference("rewards:manage");
const auditLabels = {
  reset: "Test balance reset",
  issued: "Recovery QR issued",
  restored: "Card restored",
  unenroll: "Unenrolled",
};
function RecoveryCode({ secret, done }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), 300000);
    return () => clearTimeout(timer);
  }, []);
  const qr = qrcode(0, "M");
  qr.addData("https://dacandyshopllc.com/rewards/#recover=" + secret);
  qr.make();
  return (
    <Sheet title="Restore card" close={done}>
      {expired ? (
        <p>Code expired. Verify the member and issue a new QR.</p>
      ) : (
        <>
          <div
            className="recovery-code"
            dangerouslySetInnerHTML={{
              __html: qr.createSvgTag({
                cellSize: 7,
                margin: 28,
                scalable: true,
              }),
            }}
          />
          <strong>One scan · Valid for 5 minutes</strong>
          <p>
            Have the verified member scan this in Safari and tap Restore on this
            device. Do not share or photograph this code.
          </p>
        </>
      )}
      <button onClick={done}>Done</button>
    </Sheet>
  );
}
const labels = {
  walkin: "Walk-in",
  pickup: "Online pickup",
  redeem: "Free $20 Eighth",
};
export default function Rewards({ adminToken }) {
  const [search, setSearch] = useState(""),
    [code, setCode] = useState(""),
    [modal, setModal] = useState(""),
    [orderSearch, setOrderSearch] = useState(""),
    [orderId, setOrder] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState(null),
    [error, setError] = useState("");
  const data = useQuery(dashboard, { adminToken, search, code });
  const orders = useQuery(
    pickups,
    modal === "pickup" ? { adminToken, search: orderSearch } : "skip",
  );
  const apply = useMutation(confirm);
  const manage = useMutation(management);
  const [deleteCode, setDeleteCode] = useState("");
  const [secret, setSecret] = useState("");
  async function updateMembership() {
    if (
      !pending ||
      busy ||
      (modal === "delete" &&
        deleteCode.trim().toUpperCase() !== pending.code.slice(-4))
    )
      return;
    setBusy(true);
    setError("");
    try {
      const res = await manage({
        adminToken,
        code: pending.code,
        revision: pending.revision,
        action: modal,
      });
      if (res) {
        setSecret(res.secret);
        setModal("issued");
      } else {
        toast.push(
          modal === "delete"
            ? "Member permanently deleted."
            : "Member unenrolled. History retained.",
        );
        setCode("");
        setPending(null);
        setDeleteCode("");
        setModal("");
      }
    } catch (e) {
      setError(
        typeof e.data === "string"
          ? e.data
          : "Unable to update membership. Reopen the card and verify its status.",
      );
    } finally {
      setBusy(false);
    }
  }
  const toast = useToast();
  const member = data?.current;
  function open(name) {
    if (busy) return;
    setDeleteCode("");
    setSecret("");
    setError("");
    setOrder("");
    setOrderSearch("");
    setModal(name);
    setPending(
      name === "walkin"
        ? { ...member, requestId: crypto.randomUUID() }
        : member,
    );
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
            ? { requestId: pending.requestId }
            : {}),
      });
      toast.push(
        (modal === "redeem"
          ? "Free $20 Eighth redeemed"
          : "Purchase confirmed") +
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
          ["Active members", "total"],
          ["Purchases", "purchases"],
          ["Rewards ready", "ready"],
          ["Rewards claimed", "redeemed"],
        ].map(([label, k]) => (
          <div key={k}>
            {label}
            <b>{data?.[k] ?? "–"}</b>
          </div>
        ))}
      </div>
      <div className="member-tools">
        <button className="go" onClick={() => open("scan")}>
          <ScanLine />
          Scan member card
        </button>
        <label className="find">
          <Search size={19} />
          <input
            placeholder="Search name, phone or code"
            aria-label="Search members"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <h2>{search ? "Search results" : "Recent members"}</h2>
      {!!data?.members.length && (
        <div aria-hidden="true" className="member-head">
          <b>Member</b>
          <b>Phone</b>
          <b>Member code</b>
          <b>Progress</b>
        </div>
      )}
      {data?.members.map((m) => (
        <button className="row" key={m.code} onClick={() => choose(m.code)}>
          <b className="member-name">{m.nickname}</b>
          <small className="member-phone">
            {m.phoneLast4 ? "••• ••• " + m.phoneLast4 : "—"}
          </small>
          <small className="member-code">{m.code}</small>
          <span className="member-status">
            {!m.inactive && (
              <i className="mini-checks" aria-hidden="true">
                {Array.from({ length: 10 }, (_, i) => (
                  <i
                    key={i}
                    className={
                      i < (m.credits ? m.credits % 10 || 10 : 0) ? "on" : ""
                    }
                  />
                ))}
              </i>
            )}
            {m.inactive
              ? "Inactive"
              : m.credits >= 10
                ? Math.floor(m.credits / 10) + " ready"
                : m.credits + " / 10"}
          </span>
          <ChevronRight className="member-arrow" size={18} />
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
              <div className="line">
                <small>{member.code}</small>
                <small>{member.redeemed ?? 0} rewards claimed</small>
              </div>
              {member.phone && (
                <small>
                  Phone{" "}
                  {member.phone.replace(
                    /^(\d{3})(\d{3})(\d{4})$/,
                    "($1) $2-$3",
                  )}
                </small>
              )}
              {member.inactive ? (
                <>
                  <strong>Inactive membership</strong>
                  <p>
                    Archived balance · {member.credits} credits. This card can
                    no longer earn or redeem rewards.
                  </p>
                </>
              ) : (
                <>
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
                  {member.credits >= 10 && (
                    <>
                      <button className="go" onClick={() => open("redeem")}>
                        <Gift />
                        Redeem Free $20 Eighth
                      </button>
                      <button onClick={() => open("")}>Save for later</button>
                    </>
                  )}
                  <div className="pair">
                    <button onClick={() => open("recover")}>
                      Restore card
                    </button>
                    <button
                      className="danger-link"
                      onClick={() => open("unenroll")}
                    >
                      Unenroll
                    </button>
                  </div>
                </>
              )}
              <h3>Recent history</h3>
              {!data.events.length && <p>No purchases yet.</p>}
              {data.events.map((e) => (
                <div className="event" key={e._id}>
                  <b>
                    {labels[e.kind] || auditLabels[e.kind]}{" "}
                    {e.kind === "pickup" ? e.reference : ""}
                  </b>{" "}
                  {auditLabels[e.kind]
                    ? ""
                    : " · " + (e.kind === "redeem" ? "−10" : "+1")}
                  <small>
                    {new Date(e._creationTime).toLocaleString()} · {e.actor}
                  </small>
                </div>
              ))}
              <div className="delete-area">
                <button
                  className="delete-member"
                  onClick={() => open("delete")}
                >
                  <Trash2 size={16} />
                  Delete member
                </button>
              </div>
            </>
          )}
        </Sheet>
      )}
      {modal === "delete" && pending && (
        <Sheet title="Delete member permanently?" close={() => open("member")}>
          <div className="person">
            <b>{pending.nickname}</b>
            <small>{pending.code}</small>
            {pending.phone && (
              <small>Phone ending in {pending.phone.slice(-4)}</small>
            )}
            <strong>{pending.credits} checks</strong>
          </div>
          <p>
            This removes the rewards profile, balance, saved rewards and
            history. The card will stop working. Purchase orders stay on file.
            This cannot be undone.
          </p>
          <label>
            Enter <strong>{pending.code.slice(-4)}</strong> to confirm
            <input
              autoComplete="off"
              maxLength={4}
              value={deleteCode}
              onChange={(e) => setDeleteCode(e.target.value)}
              disabled={busy}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          {data && pending.revision !== member?.revision && (
            <p role="alert">Membership changed. Reopen the member details.</p>
          )}
          <button disabled={busy} onClick={() => open("member")}>
            Cancel
          </button>
          <button
            className="danger-confirm"
            disabled={
              busy ||
              pending.revision !== member?.revision ||
              deleteCode.trim().toUpperCase() !== pending.code.slice(-4)
            }
            onClick={updateMembership}
          >
            {busy ? "Deleting…" : "Delete permanently"}
          </button>
        </Sheet>
      )}
      {modal === "issued" && secret && (
        <RecoveryCode secret={secret} done={() => open("member")} />
      )}
      {["recover", "unenroll"].includes(modal) && pending && (
        <Sheet
          title={modal === "recover" ? "Restore card?" : "Unenroll member?"}
          close={() => open("member")}
        >
          <div className="person">
            <b>{pending.nickname}</b>
            <small>{pending.code}</small>
            {pending.phone && (
              <small>Phone ending in {pending.phone.slice(-4)}</small>
            )}
            <strong>{pending.credits} credits</strong>
          </div>
          {modal === "recover" ? (
            <>
              <p>
                First try refreshing the original browser. If access was lost,
                verify the member using their saved card or matching purchase
                history. A name or phone number alone is insufficient.
              </p>
              <p>
                The QR restores this membership on one device. The prior browser
                loses access. Credits and history stay intact.
              </p>
            </>
          ) : (
            <>
              <p>
                The old QR and Wallet pass will stop earning and redeeming
                immediately. A saved pass may still appear on the phone.
              </p>
              <p>
                History and balance stay archived. Rejoining starts at zero. For
                a failed download, restore the existing card instead.
              </p>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button
            disabled={busy || pending.revision !== member?.revision}
            className={modal === "recover" ? "go" : "danger-confirm"}
            onClick={updateMembership}
          >
            {busy
              ? "Saving…"
              : modal === "recover"
                ? "Verified member · Create QR"
                : "Confirm unenrollment"}
          </button>
          <button disabled={busy} onClick={() => open("member")}>
            Cancel
          </button>
        </Sheet>
      )}
      {isAction && pending && (
        <Sheet
          title={modal === "redeem" ? "Redeem Free $20 Eighth?" : labels[modal]}
          close={() => open("member")}
        >
          <div className="person">
            <b>{pending.nickname}</b>
            <small>{pending.code}</small>
            {pending.phone && (
              <small>Phone ending in {pending.phone.slice(-4)}</small>
            )}
          </div>
          {modal === "walkin" && (
            <div className="line">
              <span>After confirmation</span>
              <strong>
                {(pending.credits + 1) % 10 || 10} of 10
                {(pending.credits + 1) % 10 === 0
                  ? " · Free $20 Eighth ready. Redeem now or save it."
                  : ""}
              </strong>
            </div>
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
              ? "Use 10 credits. " +
                (pending.credits - 10) +
                " will remain. Confirm only when handing over the reward."
              : "Confirm this member’s paid purchase to add one credit."}
          </p>
          {error && <p role="alert">{error}</p>}
          <button
            className="go"
            disabled={
              busy ||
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
