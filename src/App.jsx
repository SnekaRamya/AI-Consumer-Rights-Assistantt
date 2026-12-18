import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
} from "react";

import {
  Home,
  FileText,
  Camera,
  ChevronLeft,
  Plus,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Copy,
  ShieldCheck,
  Receipt,
  ImageIcon,
  Loader2,
  X,
  ChevronRight,
  HelpCircle,
  Send,
  Trash2,
  Settings as SettingsIcon,
  Bell,
  Fingerprint,
  RotateCcw,
  Check,
  MessageCircle,
  Sparkles,
} from "lucide-react";

/* ================================================================
   DESIGN TOKENS
================================================================ */

const CATEGORY_META = {
  Defect: {
    color: "#B0472E",
    label: "Defect",
  },
  Delivery: {
    color: "#2F6F5E",
    label: "Delivery",
  },
  Billing: {
    color: "#C89B3C",
    label: "Billing",
  },
  Warranty: {
    color: "#52606D",
    label: "Warranty",
  },
  Service: {
    color: "#6B5B7A",
    label: "Service",
  },
};

const OUTCOME_META = {
  Supporting: {
    color: "#2F6F5E",
    short: "Supporting",
  },
  "Partially Supporting": {
    color: "#C89B3C",
    short: "Partial",
  },
  "Insufficient Evidence": {
    color: "#8A8377",
    short: "Insufficient",
  },
  "Potentially Inconsistent": {
    color: "#B0472E",
    short: "Inconsistent",
  },
  "Not Applicable": {
    color: "#C6C0B2",
    short: "N/A",
  },
};

const OUTCOME_SCORE = {
  Supporting: 1,
  "Partially Supporting": 0.6,
  "Insufficient Evidence": 0.3,
  "Potentially Inconsistent": 0,
};

const STATUS_META = {
  Filed: {
    color: "#52606D",
  },
  "Awaiting Response": {
    color: "#C89B3C",
  },
  Resolved: {
    color: "#2F6F5E",
  },
};

const DEFAULT_SETTINGS = {
  weights: {
    w1: 34,
    w2: 33,
    w3: 33,
  },
  thresholds: {
    supporting: 85,
    partial: 55,
    insufficient: 25,
  },
  notificationsEnabled: false,
  leadDays: 14,
};

/*
  Spring Boot backend URL.

  For Vite:
  .env
  VITE_API_BASE_URL=http://localhost:8080/api

  If it is empty, the app will use the demo analysis mode.
*/
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "";

const DEMO_MODE =
  String(import.meta.env.VITE_DEMO_MODE || "true") === "true";

/* ================================================================
   HELPERS
================================================================ */

function uid() {
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 8)
  );
}

function safeObject(value, fallback = {}) {
  return value && typeof value === "object" ? value : fallback;
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

/* ================================================================
   CONSISTENCY CALCULATION
================================================================ */

function computeCE(consistency = {}, weights = DEFAULT_SETTINGS.weights) {
  const pairs = [
    {
      key: "textVsImage",
      w: Number(weights?.w1) || 0,
    },
    {
      key: "textVsBill",
      w: Number(weights?.w2) || 0,
    },
    {
      key: "billVsImage",
      w: Number(weights?.w3) || 0,
    },
  ];

  const applicable = pairs.filter(
    (p) =>
      consistency[p.key] &&
      consistency[p.key] !== "Not Applicable" &&
      OUTCOME_SCORE[consistency[p.key]] !== undefined
  );

  if (applicable.length === 0) {
    return null;
  }

  const totalW =
    applicable.reduce((sum, item) => sum + item.w, 0) || 1;

  return applicable.reduce(
    (sum, item) =>
      sum +
      (item.w / totalW) *
        OUTCOME_SCORE[consistency[item.key]],
    0
  );
}

function bucketFromCE(
  ce,
  thresholds = DEFAULT_SETTINGS.thresholds
) {
  if (ce === null || ce === undefined) {
    return "Insufficient Evidence";
  }

  const supporting =
    Number(thresholds?.supporting ?? 85) / 100;

  const partial =
    Number(thresholds?.partial ?? 55) / 100;

  const insufficient =
    Number(thresholds?.insufficient ?? 25) / 100;

  if (ce >= supporting) {
    return "Supporting";
  }

  if (ce >= partial) {
    return "Partially Supporting";
  }

  if (ce >= insufficient) {
    return "Insufficient Evidence";
  }

  return "Potentially Inconsistent";
}

/* ================================================================
   DATE HELPERS
================================================================ */

function parseDateLoose(str) {
  if (!str || typeof str !== "string") {
    return null;
  }

  const value = str.trim();

  if (!value) {
    return null;
  }

  let d = new Date(value);

  if (!Number.isNaN(d.getTime())) {
    return d;
  }

  const isoMatch = value.match(
    /(\d{4})-(\d{1,2})-(\d{1,2})/
  );

  if (isoMatch) {
    d = new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3])
    );

    if (!Number.isNaN(d.getTime())) {
      return d;
    }
  }

  const slashMatch = value.match(
    /(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/
  );

  if (slashMatch) {
    let year = Number(slashMatch[3]);

    if (year < 100) {
      year += 2000;
    }

    d = new Date(
      year,
      Number(slashMatch[2]) - 1,
      Number(slashMatch[1])
    );

    if (!Number.isNaN(d.getTime())) {
      return d;
    }
  }

  return null;
}

function daysUntil(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return null;
  }

  const target = new Date(date);
  target.setHours(0, 0, 0, 0);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Math.round(
    (target.getTime() - today.getTime()) / 86400000
  );
}

function buildReminders(
  complaints = [],
  leadDays = 14
) {
  const items = [];

  for (const complaint of complaints) {
    const warrantyString =
      complaint?.result?.bill?.warranty;

    const warrantyDate =
      parseDateLoose(warrantyString);

    if (warrantyDate) {
      const du = daysUntil(warrantyDate);

      if (
        du !== null &&
        du <= Number(leadDays)
      ) {
        items.push({
          id: `${complaint.id}-w`,
          complaintId: complaint.id,
          type: "Warranty",
          label:
            complaint?.result?.bill?.product ||
            "Product",
          du,
          date: warrantyDate,
        });
      }
    }

    if (complaint.followUpDate) {
      const followDate =
        parseDateLoose(complaint.followUpDate);

      if (followDate) {
        const du = daysUntil(followDate);

        if (
          du !== null &&
          du <= Number(leadDays)
        ) {
          items.push({
            id: `${complaint.id}-f`,
            complaintId: complaint.id,
            type: "Follow-up",
            label:
              complaint?.result?.text?.product ||
              complaint?.result?.bill?.product ||
              "Complaint",
            du,
            date: followDate,
          });
        }
      }
    }
  }

  items.sort((a, b) => a.du - b.du);

  return items;
}

/* ================================================================
   PASSKEY
================================================================ */

function bufToB64url(buf) {
  const bytes = new Uint8Array(buf);
  let str = "";

  for (let i = 0; i < bytes.length; i++) {
    str += String.fromCharCode(bytes[i]);
  }

  return btoa(str)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function b64urlToBuf(value) {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padding =
    base64.length % 4
      ? "=".repeat(4 - (base64.length % 4))
      : "";

  const str = atob(base64 + padding);

  const output = new Uint8Array(str.length);

  for (let i = 0; i < str.length; i++) {
    output[i] = str.charCodeAt(i);
  }

  return output.buffer;
}

async function registerPasskey(name) {
  try {
    if (
      typeof window === "undefined" ||
      !window.PublicKeyCredential ||
      !navigator.credentials
    ) {
      throw new Error("unsupported");
    }

    const challenge =
      crypto.getRandomValues(
        new Uint8Array(32)
      );

    const userId =
      crypto.getRandomValues(
        new Uint8Array(16)
      );

    const credential =
      await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: {
            name: "Redress",
          },
          user: {
            id: userId,
            name: name || "redress-user",
            displayName:
              name || "Redress User",
          },
          pubKeyCredParams: [
            {
              alg: -7,
              type: "public-key",
            },
            {
              alg: -257,
              type: "public-key",
            },
          ],
          authenticatorSelection: {
            userVerification: "preferred",
          },
          timeout: 60000,
          attestation: "none",
        },
      });

    if (!credential) {
      throw new Error("credential-failed");
    }

    return {
      id: bufToB64url(credential.rawId),
      simulated: false,
    };
  } catch {
    const fake =
      crypto.getRandomValues(
        new Uint8Array(16)
      );

    await new Promise((resolve) =>
      setTimeout(resolve, 700)
    );

    return {
      id: bufToB64url(fake.buffer),
      simulated: true,
    };
  }
}

async function unlockWithPasskey(credential) {
  try {
    if (
      !credential ||
      credential.simulated ||
      !window.PublicKeyCredential ||
      !navigator.credentials
    ) {
      throw new Error("simulated");
    }

    const challenge =
      crypto.getRandomValues(
        new Uint8Array(32)
      );

    await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: b64urlToBuf(
              credential.id
            ),
            type: "public-key",
          },
        ],
        userVerification: "preferred",
        timeout: 60000,
      },
    });

    return {
      ok: true,
      simulated: false,
    };
  } catch {
    await new Promise((resolve) =>
      setTimeout(resolve, 850)
    );

    return {
      ok: true,
      simulated: true,
    };
  }
}

/* ================================================================
   FILE HELPERS
================================================================ */

const MAX_IMAGE_DIMENSION = 1600;
const IMAGE_JPEG_QUALITY = 0.82;

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(reader.result);
    };

    reader.onerror = () => {
      reject(
        new Error(
          "Couldn't read that file. Please try again."
        )
      );
    };

    reader.readAsDataURL(file);
  });
}

function loadImageEl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => resolve(img);

    img.onerror = () =>
      reject(new Error("unreadable-image"));

    img.src = dataUrl;
  });
}

async function fileToPayload(file) {
  if (!file) {
    throw new Error("No file selected.");
  }

  if (
    !file.type ||
    !file.type.startsWith("image/")
  ) {
    throw new Error(
      "Please choose an image file."
    );
  }

  if (
    file.size >
    25 * 1024 * 1024
  ) {
    throw new Error(
      "That photo is larger than 25MB. Please choose a smaller one."
    );
  }

  const rawDataUrl =
    await readFileAsDataURL(file);

  try {
    const img =
      await loadImageEl(rawDataUrl);

    const maxDimension =
      Math.max(
        img.width,
        img.height
      );

    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION /
        maxDimension
    );

    const targetW = Math.max(
      1,
      Math.round(img.width * scale)
    );

    const targetH = Math.max(
      1,
      Math.round(img.height * scale)
    );

    const canvas =
      document.createElement("canvas");

    canvas.width = targetW;
    canvas.height = targetH;

    const ctx =
      canvas.getContext("2d");

    if (!ctx) {
      throw new Error("canvas-error");
    }

    ctx.drawImage(
      img,
      0,
      0,
      targetW,
      targetH
    );

    const compressed =
      canvas.toDataURL(
        "image/jpeg",
        IMAGE_JPEG_QUALITY
      );

    const finalDataUrl =
      compressed.length > 100 &&
      compressed.length <
        rawDataUrl.length
        ? compressed
        : rawDataUrl;

    const mime =
      finalDataUrl.slice(
        finalDataUrl.indexOf(":") + 1,
        finalDataUrl.indexOf(";")
      );

    return {
      data: finalDataUrl.split(",")[1],
      mime,
      previewUrl: finalDataUrl,
      name: file.name,
    };
  } catch {
    return {
      data: rawDataUrl.split(",")[1],
      mime:
        file.type || "image/jpeg",
      previewUrl: rawDataUrl,
      name: file.name,
    };
  }
}

/* ================================================================
   LOCAL STORAGE
================================================================ */

function getJSON(key, fallback) {
  try {
    const value =
      localStorage.getItem(key);

    if (!value) {
      return fallback;
    }

    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function setJSON(key, value) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify(value)
    );

    return true;
  } catch {
    return false;
  }
}

function removeJSON(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

function loadComplaints() {
  const ids =
    getJSON("complaints-index", []);

  const output = [];

  for (const id of ids) {
    const complaint =
      getJSON(
        `complaint:${id}`,
        null
      );

    if (complaint) {
      output.push(complaint);
    }
  }

  output.sort(
    (a, b) =>
      Number(b.createdAt || 0) -
      Number(a.createdAt || 0)
  );

  return output;
}

function saveComplaint(complaint) {
  setJSON(
    `complaint:${complaint.id}`,
    complaint
  );

  const ids =
    getJSON(
      "complaints-index",
      []
    );

  if (!ids.includes(complaint.id)) {
    ids.push(complaint.id);

    setJSON(
      "complaints-index",
      ids
    );
  }
}

function deleteComplaintRec(id) {
  removeJSON(
    `complaint:${id}`
  );

  const ids =
    getJSON(
      "complaints-index",
      []
    ).filter(
      (item) => item !== id
    );

  setJSON(
    "complaints-index",
    ids
  );
}

/* ================================================================
   BACKEND API
================================================================ */

/*
  Expected Spring Boot endpoints:

  POST /api/complaints/analyze
  POST /api/complaints/chat

  Frontend sends JSON.

  The frontend does NOT contain an Anthropic API key.
*/

async function callBackend(
  endpoint,
  body
) {
  if (!API_BASE_URL) {
    throw new Error(
      "Backend URL is not configured."
    );
  }

  let response;

  try {
    response =
      await fetch(
        `${API_BASE_URL}${endpoint}`,
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify(body),
        }
      );
  } catch {
    throw new Error(
      "Couldn't reach the Redress backend. Check that the Spring Boot server is running."
    );
  }

  let data = null;

  try {
    data =
      await response.json();
  } catch {
    throw new Error(
      `The server returned an unreadable response (${response.status}).`
    );
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        data?.error ||
        `Server error (${response.status}).`
    );
  }

  return data;
}

/* ================================================================
   DEMO AI ANALYSIS
================================================================ */

function createDemoAnalysis({
  text,
  bill,
  product,
}) {
  const lower =
    String(text || "").toLowerCase();

  let classification = "Service";

  if (
    lower.includes("delivery") ||
    lower.includes("late") ||
    lower.includes("delayed")
  ) {
    classification = "Delivery";
  } else if (
    lower.includes("bill") ||
    lower.includes("invoice") ||
    lower.includes("charge") ||
    lower.includes("payment")
  ) {
    classification = "Billing";
  } else if (
    lower.includes("warranty")
  ) {
    classification = "Warranty";
  } else if (
    lower.includes("broken") ||
    lower.includes("defect") ||
    lower.includes("damaged") ||
    lower.includes("not working") ||
    lower.includes("stopped")
  ) {
    classification = "Defect";
  }

  const productName =
    bill?.name ||
    bill?.product ||
    "Product";

  const consistency = {
    textVsImage: product
      ? "Partially Supporting"
      : "Not Applicable",

    textVsBill: bill
      ? "Partially Supporting"
      : "Not Applicable",

    billVsImage:
      bill && product
        ? "Partially Supporting"
        : "Not Applicable",

    overall:
      bill || product
        ? "Partially Supporting"
        : "Insufficient Evidence",

    explanation:
      "This is a demonstration analysis. Connect the Spring Boot AI endpoint to perform evidence-grounded analysis.",
  };

  return {
    validity: {
      isValid:
        String(text || "").trim().length >= 10,
      reason:
        String(text || "").trim().length >= 10
          ? null
          : "Please describe the product and what went wrong.",
    },

    bill: {
      provided: Boolean(bill),
      product: bill?.product || null,
      seller: bill?.seller || null,
      date: bill?.date || null,
      price: bill?.price || null,
      invoiceNumber:
        bill?.invoiceNumber || null,
      warranty:
        bill?.warranty || null,
      lowConfidenceFields: [],
    },

    image: {
      provided: Boolean(product),
      visibleDefects: product
        ? [
            "Product image uploaded for AI-assisted inspection."
          ]
        : [],
      notes: product
        ? "Connect the AI backend to perform actual visual analysis."
        : "",
    },

    text: {
      product: productName,
      problem: text,
      purchasePeriod: null,
      priorSellerResponse: null,
    },

    consistency,

    classification,

    guidance: {
      rights: [
        "Keep your bill, receipt, warranty information, and communication with the seller.",
        "Clearly describe the problem and the resolution you are requesting.",
        "Ask the seller for a written response when possible.",
      ],

      nextSteps: [
        "Review the evidence and make sure the details are correct.",
        "Contact the seller and explain the issue clearly.",
        "Keep copies of your complaint and the seller's response.",
      ],
    },

    letter: {
      subject: `Complaint regarding ${productName}`,

      body: `Dear Seller,

I am writing regarding my ${productName}.

${text}

I request that you review this matter and provide an appropriate resolution.

Please let me know the next steps.

Regards,
Consumer`,
    },
  };
}

/* ================================================================
   COMPLAINT ANALYSIS
================================================================ */

async function analyzeComplaint({
  text,
  bill,
  product,
}) {
  /*
    Demo mode lets the UI run without a backend.

    Once Spring Boot is ready:
    VITE_DEMO_MODE=false
    VITE_API_BASE_URL=http://localhost:8080/api
  */

  if (
    DEMO_MODE ||
    !API_BASE_URL
  ) {
    await new Promise(
      (resolve) =>
        setTimeout(resolve, 1200)
    );

    return createDemoAnalysis({
      text,
      bill,
      product,
    });
  }

  const result =
    await callBackend(
      "/complaints/analyze",
      {
        text,
        bill,
        product,
      }
    );

  return normalizeAnalysis(result);
}

function normalizeAnalysis(result) {
  const value =
    safeObject(result);

  return {
    validity: {
      isValid:
        value.validity?.isValid !== false,

      reason:
        value.validity?.reason ||
        null,
    },

    bill: {
      provided:
        Boolean(value.bill?.provided),

      product:
        value.bill?.product ||
        null,

      seller:
        value.bill?.seller ||
        null,

      date:
        value.bill?.date ||
        null,

      price:
        value.bill?.price ||
        null,

      invoiceNumber:
        value.bill?.invoiceNumber ||
        null,

      warranty:
        value.bill?.warranty ||
        null,

      lowConfidenceFields:
        safeArray(
          value.bill?.lowConfidenceFields
        ),
    },

    image: {
      provided:
        Boolean(value.image?.provided),

      visibleDefects:
        safeArray(
          value.image?.visibleDefects
        ),

      notes:
        value.image?.notes || "",
    },

    text: {
      product:
        value.text?.product ||
        null,

      problem:
        value.text?.problem ||
        "",

      purchasePeriod:
        value.text?.purchasePeriod ||
        null,

      priorSellerResponse:
        value.text?.priorSellerResponse ||
        null,
    },

    consistency: {
      textVsImage:
        value.consistency?.textVsImage ||
        "Not Applicable",

      textVsBill:
        value.consistency?.textVsBill ||
        "Not Applicable",

      billVsImage:
        value.consistency?.billVsImage ||
        "Not Applicable",

      overall:
        value.consistency?.overall ||
        "Insufficient Evidence",

      explanation:
        value.consistency?.explanation ||
        "",
    },

    classification:
      value.classification ||
      "Service",

    guidance: {
      rights:
        safeArray(
          value.guidance?.rights
        ),

      nextSteps:
        safeArray(
          value.guidance?.nextSteps
        ),
    },

    letter: {
      subject:
        value.letter?.subject ||
        "Consumer Complaint",

      body:
        value.letter?.body ||
        "",
    },
  };
}

/* ================================================================
   CHAT
================================================================ */

function buildChatContext(ctx) {
  return `
You are the Redress consumer-rights assistant.

Stay strictly grounded in the complaint information below.

COMPLAINT:
${ctx.text || ""}

CLASSIFICATION:
${ctx.classification || "Unclassified"}

BILL:
${JSON.stringify(
  ctx.bill || {}
)}

PRODUCT PHOTO:
${JSON.stringify(
  ctx.image || {}
)}

CONSISTENCY:
${ctx.consistency?.overall || "Unknown"}

CONSISTENCY EXPLANATION:
${ctx.consistency?.explanation || ""}

CURRENT LETTER SUBJECT:
${ctx.letter?.subject || ""}

CURRENT LETTER:
${ctx.letter?.body || ""}

Do not invent facts, sellers, dates, prices, or warranty information.
`;
}

async function chatWithAssistant(
  history,
  ctx
) {
  if (!history.length) {
    throw new Error(
      "No message to send."
    );
  }

  if (
    DEMO_MODE ||
    !API_BASE_URL
  ) {
    await new Promise(
      (resolve) =>
        setTimeout(resolve, 900)
    );

    const latest =
      history[history.length - 1];

    const userText =
      latest?.text || "";

    let reply =
      "I can help you review this complaint. Please check that the evidence and details in your letter are accurate before sending it.";

    let letterUpdate = null;

    const lower =
      userText.toLowerCase();

    if (
      lower.includes("short") ||
      lower.includes("shorter")
    ) {
      const current =
        ctx.letter?.body || "";

      letterUpdate = {
        subject:
          ctx.letter?.subject ||
          "Consumer Complaint",

        body:
          current.length > 500
            ? current.slice(0, 500) +
              "\n\nRegards,\nConsumer"
            : current,
      };

      reply =
        "I shortened the letter while keeping its main complaint and requested resolution.";
    } else if (
      lower.includes("polite") ||
      lower.includes("soft")
    ) {
      letterUpdate = {
        subject:
          ctx.letter?.subject ||
          "Consumer Complaint",

        body:
          `Dear Seller,\n\n${ctx.text || "I am writing regarding my purchase and the issue described above."}\n\nI would appreciate it if you could review this matter and provide an appropriate resolution.\n\nRegards,\nConsumer`,
      };

      reply =
        "I made the letter more polite while keeping the complaint factual.";
    }

    return {
      reply,
      letterUpdate,
      raw: JSON.stringify({
        reply,
        letterUpdate,
      }),
    };
  }

  const context =
    buildChatContext(ctx);

  const result =
    await callBackend(
      "/complaints/chat",
      {
        history,
        context,
      }
    );

  return {
    reply:
      result?.reply ||
      "I couldn't generate a response.",

    letterUpdate:
      result?.letterUpdate ||
      null,

    raw: JSON.stringify(result),
  };
}

/* ================================================================
   SHARED UI
================================================================ */

function TopBar({
  title,
  onBack,
  right,
}) {
  return (
    <div className="topbar">
      <div className="topbar-side">
        {onBack ? (
          <button
            className="icon-btn"
            onClick={onBack}
            aria-label="Back"
          >
            <ChevronLeft size={20} />
          </button>
        ) : (
          <span
            style={{
              width: 36,
            }}
          />
        )}
      </div>

      <div className="topbar-title">
        {title}
      </div>

      <div
        className="topbar-side"
        style={{
          justifyContent:
            "flex-end",
        }}
      >
        {right}
      </div>
    </div>
  );
}

function PillTag({
  text,
  color,
}) {
  return (
    <span
      className="pill"
      style={{
        borderColor: color,
        color,
      }}
    >
      <span
        className="pill-dot"
        style={{
          background: color,
        }}
      />
      {text}
    </span>
  );
}

function Progress({
  step,
  total,
}) {
  return (
    <div className="progress">
      {Array.from({
        length: total,
      }).map((_, index) => (
        <div
          key={index}
          className={
            "progress-seg" +
            (index < step
              ? " filled"
              : "")
          }
        />
      ))}
    </div>
  );
}

function EmptyState({
  icon,
  title,
  body,
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        {icon}
      </div>

      <div className="empty-title">
        {title}
      </div>

      <div className="empty-body">
        {body}
      </div>
    </div>
  );
}

function EvidenceThumbs({
  billSrc,
  productSrc,
  onOpen,
}) {
  if (!billSrc && !productSrc) {
    return null;
  }

  return (
    <div className="thumb-row">
      {billSrc && (
        <div
          className="thumb"
          onClick={() =>
            onOpen(billSrc)
          }
        >
          <img
            src={billSrc}
            alt="Bill"
          />

          <span className="thumb-label">
            <Receipt size={11} />
            Bill
          </span>
        </div>
      )}

      {productSrc && (
        <div
          className="thumb"
          onClick={() =>
            onOpen(productSrc)
          }
        >
          <img
            src={productSrc}
            alt="Product"
          />

          <span className="thumb-label">
            <ImageIcon size={11} />
            Product
          </span>
        </div>
      )}
    </div>
  );
}

function ImageOverlay({
  src,
  onClose,
}) {
  if (!src) {
    return null;
  }

  return (
    <div
      className="img-overlay"
      onClick={onClose}
    >
      <button
        className="icon-btn overlay-close"
        onClick={onClose}
        aria-label="Close image"
      >
        <X
          size={20}
          color="#EFEBE1"
        />
      </button>

      <img
        src={src}
        alt=""
        onClick={(event) =>
          event.stopPropagation()
        }
      />
    </div>
  );
}

/* ================================================================
   CONSISTENCY PANEL
================================================================ */

function ConsistencyPanel({
  consistency = {},
  settings,
}) {
  const overallMeta =
    OUTCOME_META[
      consistency.overall
    ] ||
    OUTCOME_META[
      "Not Applicable"
    ];

  const ce = computeCE(
    consistency,
    settings.weights
  );

  const formulaBucket =
    bucketFromCE(
      ce,
      settings.thresholds
    );

  const formulaMeta =
    OUTCOME_META[
      formulaBucket
    ];

  const cePct =
    ce === null
      ? null
      : Math.round(ce * 100);

  const pairRows = [
    [
      "Description ↔ Product photo",
      consistency.textVsImage,
    ],
    [
      "Description ↔ Bill",
      consistency.textVsBill,
    ],
    [
      "Bill ↔ Product photo",
      consistency.billVsImage,
    ],
  ];

  return (
    <div className="card">
      <div className="consist-overall">
        <span>
          Model judgment (overall)
        </span>

        <PillTag
          text={overallMeta.short}
          color={overallMeta.color}
        />
      </div>

      {pairRows.map(
        ([label, value]) => {
          const meta =
            OUTCOME_META[value] ||
            OUTCOME_META[
              "Not Applicable"
            ];

          return (
            <div
              className="consist-row"
              key={label}
            >
              <span className="consist-label">
                {label}
              </span>

              <PillTag
                text={meta.short}
                color={meta.color}
              />
            </div>
          );
        }
      )}

      <p className="explain">
        {consistency.explanation ||
          "No consistency explanation available."}
      </p>

      <div className="ce-block">
        <div className="ce-head">
          <span className="ce-title">
            Formula-based score · C_E
          </span>

          <span
            className="ce-value"
            style={{
              color:
                formulaMeta.color,
            }}
          >
            {cePct === null
              ? "—"
              : `${cePct}%`}
          </span>
        </div>

        <div className="ce-track">
          <div
            className="ce-fill"
            style={{
              width: `${cePct ?? 0}%`,
              background:
                formulaMeta.color,
            }}
          />
        </div>

        <div className="ce-foot">
          <span>
            C_E = w1·C(T,I) +
            w2·C(T,B) +
            w3·C(B,I)
          </span>

          <PillTag
            text={formulaMeta.short}
            color={formulaMeta.color}
          />
        </div>

        <div className="ce-weights">
          Weights in use:
          {" "}
          T-I {settings.weights.w1}%
          {" · "}
          T-B {settings.weights.w2}%
          {" · "}
          B-I {settings.weights.w3}%
        </div>
      </div>
    </div>
  );
}

/* ================================================================
   REGISTER
================================================================ */

function RegisterScreen({
  onRegistered,
}) {
  const [name, setName] =
    useState("");

  const [busy, setBusy] =
    useState(false);

  const [note, setNote] =
    useState("");

  const go = async () => {
    const trimmed =
      name.trim();

    if (!trimmed) {
      return;
    }

    setBusy(true);
    setNote("");

    try {
      const credential =
        await registerPasskey(
          trimmed
        );

      const profile = {
        name: trimmed,
      };

      setJSON(
        "profile",
        profile
      );

      setJSON(
        "credential",
        credential
      );

      setNote(
        credential.simulated
          ? "Passkeys aren't available in this browser preview — using simulated verification."
          : "Passkey created on this device."
      );

      onRegistered({
        profile,
        credential,
      });
    } catch (error) {
      setNote(
        error.message ||
          "Unable to create your profile."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen auth-screen">
      <div className="auth-hero">
        <ShieldCheck
          size={34}
          color="#EFEBE1"
        />

        <div className="brand">
          Redress
        </div>

        <div className="brand-tag">
          Evidence-grounded
          consumer complaints
        </div>
      </div>

      <div className="auth-card">
        <div className="field-label">
          What should we call you?
        </div>

        <input
          className="text-input"
          placeholder="Your name"
          value={name}
          onChange={(event) =>
            setName(event.target.value)
          }
          onKeyDown={(event) => {
            if (
              event.key === "Enter"
            ) {
              go();
            }
          }}
        />

        <p className="auth-note">
          No password to remember.
          Redress uses your device's
          built-in passkey when
          available.
        </p>

        <button
          className="btn-primary"
          disabled={
            !name.trim() || busy
          }
          onClick={go}
        >
          {busy ? (
            <Loader2
              size={16}
              className="spin"
            />
          ) : (
            <Fingerprint size={16} />
          )}

          {busy
            ? "Setting up passkey…"
            : "Create passkey & continue"}
        </button>

        {note && (
          <p className="auth-fallback-note">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}

/* ================================================================
   LOGIN
================================================================ */

function LoginScreen({
  profile,
  credential,
  onUnlocked,
}) {
  const [busy, setBusy] =
    useState(false);

  const [note, setNote] =
    useState("");

  const go = async () => {
    setBusy(true);
    setNote("");

    const result =
      await unlockWithPasskey(
        credential
      );

    setNote(
      result.simulated
        ? "Verified using simulated verification."
        : "Verified with device passkey."
    );

    setBusy(false);

    if (result.ok) {
      setTimeout(
        () => onUnlocked(),
        400
      );
    }
  };

  const firstName =
    profile?.name
      ?.split(" ")
      ?.filter(Boolean)?.[0] ||
    "there";

  return (
    <div className="screen auth-screen">
      <div className="auth-hero">
        <ShieldCheck
          size={34}
          color="#EFEBE1"
        />

        <div className="brand">
          Redress
        </div>

        <div className="brand-tag">
          Welcome back,{" "}
          {firstName}
        </div>
      </div>

      <div
        className="auth-card"
        style={{
          alignItems: "center",
          textAlign: "center",
        }}
      >
        <div className="unlock-icon">
          <Fingerprint
            size={30}
            color={
              busy
                ? "#2F6F5E"
                : "#1E2A32"
            }
          />
        </div>

        <p
          className="auth-note"
          style={{
            marginTop: 14,
          }}
        >
          Your complaints, bills,
          and product photos are
          protected by your device
          passkey.
        </p>

        <button
          className="btn-primary"
          disabled={busy}
          onClick={go}
        >
          {busy ? (
            <Loader2
              size={16}
              className="spin"
            />
          ) : (
            <Fingerprint size={16} />
          )}

          {busy
            ? "Verifying…"
            : "Unlock with passkey"}
        </button>

        {note && (
          <p className="auth-fallback-note">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}

/* ================================================================
   DASHBOARD
================================================================ */

function DashboardScreen({
  profile,
  complaints,
  reminders,
  onNew,
  onOpen,
  onSettings,
  onReminders,
}) {
  const firstName =
    profile?.name
      ?.split(" ")
      ?.filter(Boolean)?.[0] ||
    "there";

  return (
    <div className="screen">
      <div className="dash-header">
        <div>
          <div className="dash-greeting">
            Hello, {firstName}
          </div>

          <div className="dash-sub">
            {complaints.length} complaint
            {complaints.length !== 1
              ? "s"
              : ""}{" "}
            on file
          </div>
        </div>

        <div className="dash-actions">
          <button
            className="icon-btn dash-icon-btn"
            onClick={onReminders}
            aria-label="Reminders"
          >
            <Bell size={18} />

            {reminders.length >
              0 && (
              <span className="badge">
                {reminders.length}
              </span>
            )}
          </button>

          <button
            className="icon-btn dash-icon-btn"
            onClick={onSettings}
            aria-label="Settings"
          >
            <SettingsIcon size={18} />
          </button>

          <button
            className="fab"
            onClick={onNew}
            aria-label="New complaint"
          >
            <Plus size={22} />
          </button>
        </div>
      </div>

      {reminders.length > 0 && (
        <div className="section">
          <div className="section-title">
            <Clock size={14} />
            Warranty &amp;
            follow-up
          </div>

          <div className="reminder-strip">
            {reminders
              .slice(0, 5)
              .map((reminder) => (
                <div
                  className="reminder-card"
                  key={reminder.id}
                  onClick={() => {
                    const complaint =
                      complaints.find(
                        (item) =>
                          item.id ===
                          reminder.complaintId
                      );

                    if (complaint) {
                      onOpen(complaint);
                    }
                  }}
                >
                  <div className="reminder-label">
                    {reminder.type} ·{" "}
                    {reminder.label}
                  </div>

                  <div
                    className="reminder-value"
                    style={{
                      color:
                        reminder.du < 0
                          ? "#B0472E"
                          : reminder.du <=
                            3
                          ? "#C89B3C"
                          : "#1E2A32",
                    }}
                  >
                    {reminder.du < 0
                      ? `${Math.abs(
                          reminder.du
                        )}d overdue`
                      : reminder.du === 0
                      ? "Today"
                      : `in ${reminder.du}d`}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="section">
        <div className="section-title">
          <FileText size={14} />
          Complaint history
        </div>

        {complaints.length === 0 ? (
          <EmptyState
            icon={
              <Receipt size={28} />
            }
            title="No complaints yet"
            body="Start one when something goes wrong — a defect, a late delivery, or a billing mix-up."
          />
        ) : (
          <div className="complaint-list">
            {complaints.map(
              (complaint) => {
                const meta =
                  CATEGORY_META[
                    complaint?.result
                      ?.classification
                  ] || {
                    color: "#8A8377",
                    label:
                      "Complaint",
                  };

                const statusMeta =
                  STATUS_META[
                    complaint.status
                  ] ||
                  STATUS_META.Filed;

                const text =
                  complaint.text ||
                  "";

                return (
                  <div
                    className="complaint-row"
                    key={complaint.id}
                    onClick={() =>
                      onOpen(
                        complaint
                      )
                    }
                  >
                    <div
                      className="tab"
                      style={{
                        background:
                          meta.color,
                      }}
                    />

                    <div className="complaint-row-body">
                      <div className="complaint-row-top">
                        <span className="complaint-row-title">
                          {complaint
                            ?.result
                            ?.text
                            ?.product ||
                            complaint
                              ?.result
                              ?.bill
                              ?.product ||
                            "Untitled complaint"}
                        </span>

                        <ChevronRight
                          size={16}
                          color="#8A8377"
                        />
                      </div>

                      <div className="complaint-row-snip">
                        {text.slice(
                          0,
                          65
                        )}
                        {text.length >
                        65
                          ? "…"
                          : ""}
                      </div>

                      <div className="complaint-row-meta">
                        <PillTag
                          text={
                            meta.label
                          }
                          color={
                            meta.color
                          }
                        />

                        <PillTag
                          text={
                            complaint.status ||
                            "Filed"
                          }
                          color={
                            statusMeta.color
                          }
                        />

                        <span className="complaint-row-date">
                          {new Date(
                            complaint.createdAt
                          ).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ================================================================
   DESCRIBE
================================================================ */

function DescribeScreen({
  draft,
  setDraft,
  onNext,
  onBack,
}) {
  return (
    <div className="screen">
      <TopBar
        title="New complaint"
        onBack={onBack}
      />

      <Progress
        step={1}
        total={4}
      />

      <div className="content">
        <div className="field-label">
          What went wrong?
        </div>

        <p className="hint">
          Describe the product, what
          happened, and anything the
          seller already told you.
        </p>

        <textarea
          className="textarea"
          rows={9}
          placeholder="e.g. I bought a blender on 12 August. It stopped working after three days and the seller says it's not covered because I damaged it myself."
          value={draft.text}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              text: event.target.value,
            }))
          }
        />
      </div>

      <div className="footer">
        <button
          className="btn-primary"
          disabled={
            !draft.text.trim()
          }
          onClick={onNext}
        >
          Continue
        </button>
      </div>
    </div>
  );
}

/* ================================================================
   UPLOAD
================================================================ */

function UploadScreen({
  title,
  hint,
  icon,
  existing,
  onPick,
  onSkip,
  onNext,
  onBack,
  stepIndex,
}) {
  const inputRef =
    useRef(null);

  const [busy, setBusy] =
    useState(false);

  const [uploadError, setUploadError] =
    useState(null);

  const handleFile = async (
    event
  ) => {
    const file =
      event.target.files?.[0];

    event.target.value = "";

    if (!file) {
      return;
    }

    setBusy(true);
    setUploadError(null);

    try {
      const payload =
        await fileToPayload(file);

      onPick(payload);
    } catch (error) {
      setUploadError(
        error.message ||
          "Unable to read that photo."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <TopBar
        title={title}
        onBack={onBack}
      />

      <Progress
        step={stepIndex}
        total={4}
      />

      <div className="content">
        <p className="hint">
          {hint}
        </p>

        <div
          className="upload-box"
          onClick={() =>
            inputRef.current?.click()
          }
        >
          {busy ? (
            <Loader2
              size={26}
              className="spin"
            />
          ) : existing ? (
            <img
              src={
                existing.previewUrl
              }
              alt=""
              className="upload-preview"
            />
          ) : (
            <>
              {icon}

              <div className="upload-cta">
                Tap to take or
                choose a photo
              </div>
            </>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{
            display: "none",
          }}
          onChange={handleFile}
        />

        {existing && (
          <button
            className="link-btn"
            onClick={() =>
              inputRef.current?.click()
            }
          >
            Replace photo
          </button>
        )}

        {uploadError && (
          <div
            className="warn-banner"
            style={{
              marginTop: 14,
            }}
          >
            <AlertTriangle
              size={16}
              color="#B0472E"
            />

            <div>
              <div className="warn-banner-title">
                Couldn't use that
                photo
              </div>

              <div className="warn-banner-body">
                {uploadError}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="footer footer-split">
        <button
          className="btn-ghost"
          onClick={onSkip}
        >
          Skip this step
        </button>

        <button
          className="btn-primary"
          disabled={!existing}
          onClick={onNext}
        >
          Continue
        </button>
      </div>
    </div>
  );
}

/* ================================================================
   ANALYZING
================================================================ */

function AnalyzingScreen({
  error,
  invalidReason,
  onRetry,
  onEditDescription,
  onBack,
}) {
  return (
    <div className="screen">
      <TopBar
        title="Analyzing evidence"
        onBack={onBack}
      />

      <div className="analyzing">
        {invalidReason ? (
          <>
            <AlertTriangle
              size={30}
              color="#B0472E"
            />

            <div className="analyzing-title">
              This doesn't look
              ready yet
            </div>

            <div className="analyzing-body">
              {invalidReason}
            </div>

            <button
              className="btn-primary"
              onClick={
                onEditDescription
              }
              style={{
                marginTop: 18,
              }}
            >
              Edit your
              description
            </button>
          </>
        ) : error ? (
          <>
            <AlertTriangle
              size={30}
              color="#B0472E"
            />

            <div className="analyzing-title">
              Something went
              wrong
            </div>

            <div className="analyzing-body">
              {error}
            </div>

            <button
              className="btn-primary"
              onClick={onRetry}
              style={{
                marginTop: 18,
              }}
            >
              Try again
            </button>
          </>
        ) : (
          <>
            <Loader2
              size={30}
              className="spin"
            />

            <div className="analyzing-title">
              Reading your
              evidence
            </div>

            <div className="analyzing-body">
              Extracting bill fields,
              reading the product
              photo, checking
              cross-modal consistency,
              and sorting this into a
              category.
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ================================================================
   EVIDENCE
================================================================ */

function EvidenceScreen({
  result,
  draft,
  settings,
  onBack,
  onNext,
  onOpenImage,
}) {
  const catMeta =
    CATEGORY_META[
      result.classification
    ] || {
      color: "#8A8377",
      label:
        result.classification ||
        "Complaint",
    };

  const [ack, setAck] =
    useState(false);

  const ce = computeCE(
    result.consistency,
    settings.weights
  );

  const formulaBucket =
    bucketFromCE(
      ce,
      settings.thresholds
    );

  const flagged =
    result.consistency
      ?.overall ===
      "Potentially Inconsistent" ||
    formulaBucket ===
      "Potentially Inconsistent";

  return (
    <div className="screen">
      <TopBar
        title="Evidence review"
        onBack={onBack}
      />

      <div className="content">
        <EvidenceThumbs
          billSrc={
            draft.bill?.previewUrl
          }
          productSrc={
            draft.product?.previewUrl
          }
          onOpen={onOpenImage}
        />

        {flagged && (
          <div
            className="section"
            style={{
              paddingTop:
                draft.bill ||
                draft.product
                  ? 6
                  : 0,
            }}
          >
            <div className="warn-banner">
              <AlertTriangle
                size={16}
                color="#B0472E"
              />

              <div>
                <div className="warn-banner-title">
                  This evidence doesn't
                  clearly line up
                </div>

                <div className="warn-banner-body">
                  {result
                    .consistency
                    ?.explanation ||
                    "Your description, bill, and product photo don't consistently support each other."}
                  {" "}
                  Before drafting a
                  letter, double-check
                  the evidence.
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="section">
          <div className="section-title">
            Classification
          </div>

          <div
            className="class-banner"
            style={{
              borderColor:
                catMeta.color,
            }}
          >
            <span
              className="class-dot"
              style={{
                background:
                  catMeta.color,
              }}
            />

            <span>
              {catMeta.label}
              {" "}
              complaint
            </span>
          </div>
        </div>

        <div className="section">
          <div className="section-title">
            Cross-modal evidence
            consistency
          </div>

          <ConsistencyPanel
            consistency={
              result.consistency
            }
            settings={settings}
          />
        </div>

        {result.bill?.provided && (
          <div className="section">
            <div className="section-title">
              <Receipt size={14} />
              Bill, as read
            </div>

            <div className="card kv-card">
              {[
                [
                  "Product",
                  result.bill
                    .product,
                ],
                [
                  "Seller",
                  result.bill
                    .seller,
                ],
                [
                  "Date",
                  result.bill
                    .date,
                ],
                [
                  "Price",
                  result.bill
                    .price,
                ],
                [
                  "Invoice #",
                  result.bill
                    .invoiceNumber,
                ],
                [
                  "Warranty",
                  result.bill
                    .warranty,
                ],
              ].map(
                ([key, value]) => (
                  <div
                    className="kv-row"
                    key={key}
                  >
                    <span className="kv-key">
                      {key}
                    </span>

                    <span className="kv-val">
                      {value || "—"}
                    </span>
                  </div>
                )
              )}

              {result.bill
                .lowConfidenceFields
                ?.length > 0 && (
                <p className="low-conf">
                  <HelpCircle
                    size={13}
                  />
                  Couldn't read clearly:
                  {" "}
                  {result.bill.lowConfidenceFields.join(
                    ", "
                  )}
                </p>
              )}
            </div>
          </div>
        )}

        {result.image?.provided && (
          <div className="section">
            <div className="section-title">
              <ImageIcon size={14} />
              Product photo, as
              observed
            </div>

            <div className="card">
              {result.image
                .visibleDefects
                ?.length ? (
                <ul className="defect-list">
                  {result.image.visibleDefects.map(
                    (
                      defect,
                      index
                    ) => (
                      <li
                        key={index}
                      >
                        {defect}
                      </li>
                    )
                  )}
                </ul>
              ) : (
                <p className="explain">
                  No specific defects
                  flagged from the
                  photo alone.
                </p>
              )}

              <p className="explain">
                {result.image.notes}
              </p>

              <p className="ai-caveat">
                AI-assisted
                observation, not
                proof.
              </p>
            </div>
          </div>
        )}
      </div>

      {flagged ? (
        <div className="footer">
          <label className="gate-check">
            <input
              type="checkbox"
              checked={ack}
              onChange={(event) =>
                setAck(
                  event.target.checked
                )
              }
            />

            <span>
              I've checked this
              evidence and want to
              continue anyway
            </span>
          </label>

          <div className="footer-split">
            <button
              className="btn-ghost"
              onClick={onBack}
            >
              Go back &amp; fix
              evidence
            </button>

            <button
              className="btn-primary"
              disabled={!ack}
              onClick={onNext}
            >
              See your guidance
            </button>
          </div>
        </div>
      ) : (
        <div className="footer">
          <button
            className="btn-primary"
            onClick={onNext}
          >
            See your guidance
          </button>
        </div>
      )}
    </div>
  );
}

/* ================================================================
   GUIDANCE
================================================================ */

function GuidanceScreen({
  result,
  flagged,
  onBack,
  onNext,
}) {
  return (
    <div className="screen">
      <TopBar
        title="Your guidance"
        onBack={onBack}
      />

      <div className="content">
        {flagged && (
          <div
            className="section"
            style={{
              paddingTop: 0,
            }}
          >
            <div className="warn-banner warn-banner-subtle">
              <AlertTriangle
                size={14}
                color="#B0472E"
              />

              <div className="warn-banner-body">
                The evidence was
                flagged as potentially
                inconsistent. Review it
                before sending anything.
              </div>
            </div>
          </div>
        )}

        <div className="section">
          <div className="section-title">
            <ShieldCheck size={14} />
            What generally applies
          </div>

          <div className="card">
            <ul className="guidance-list">
              {safeArray(
                result.guidance?.rights
              ).map(
                (right, index) => (
                  <li key={index}>
                    <CheckCircle2
                      size={15}
                      color="#2F6F5E"
                    />

                    <span>
                      {right}
                    </span>
                  </li>
                )
              )}
            </ul>
          </div>

          <p
            className="ai-caveat"
            style={{
              marginTop: 8,
            }}
          >
            General guidance, not
            legal advice — rules vary
            by seller policy and
            location.
          </p>
        </div>

        <div className="section">
          <div className="section-title">
            <ChevronRight size={14} />
            Next steps
          </div>

          <div className="card">
            <ol className="steps-list">
              {safeArray(
                result.guidance
                  ?.nextSteps
              ).map(
                (step, index) => (
                  <li key={index}>
                    {step}
                  </li>
                )
              )}
            </ol>
          </div>
        </div>
      </div>

      <div className="footer">
        <button
          className="btn-primary"
          onClick={onNext}
        >
          Draft my letter
        </button>
      </div>
    </div>
  );
}

/* ================================================================
   LETTER
================================================================ */

function LetterScreen({
  letter,
  onChange,
  flagged,
  onBack,
  onSave,
  saved,
  onOpenChat,
  chatCount,
}) {
  const [copied, setCopied] =
    useState(false);

  const currentLetter =
    letter || {
      subject:
        "Consumer Complaint",
      body: "",
    };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `Subject: ${currentLetter.subject}\n\n${currentLetter.body}`
      );

      setCopied(true);

      setTimeout(
        () => setCopied(false),
        1800
      );
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="screen">
      <TopBar
        title="Complaint letter"
        onBack={onBack}
        right={
          <button
            className="icon-btn dash-icon-btn"
            onClick={onOpenChat}
            aria-label="Chat about this letter"
          >
            <MessageCircle size={18} />

            {chatCount > 0 && (
              <span className="badge">
                {chatCount}
              </span>
            )}
          </button>
        }
      />

      <div className="content">
        <p className="hint">
          Evidence-grounded — edit
          anything before you send it,
          or ask the assistant to
          change it.
        </p>

        {flagged && (
          <div
            className="warn-banner warn-banner-subtle"
            style={{
              marginBottom: 14,
            }}
          >
            <AlertTriangle
              size={14}
              color="#B0472E"
            />

            <div className="warn-banner-body">
              This complaint's evidence
              was flagged as potentially
              inconsistent. Review it
              before sending.
            </div>
          </div>
        )}

        <div className="letter-card">
          <div className="field-label">
            Subject
          </div>

          <input
            className="text-input"
            value={
              currentLetter.subject
            }
            onChange={(event) =>
              onChange({
                ...currentLetter,
                subject:
                  event.target.value,
              })
            }
          />

          <div
            className="field-label"
            style={{
              marginTop: 14,
            }}
          >
            Body
          </div>

          <textarea
            className="textarea letter-body"
            rows={13}
            value={
              currentLetter.body
            }
            onChange={(event) =>
              onChange({
                ...currentLetter,
                body:
                  event.target.value,
              })
            }
          />
        </div>

        <button
          className="btn-ghost full"
          onClick={copy}
        >
          <Copy size={15} />
          {copied
            ? "Copied"
            : "Copy letter"}
        </button>

        <button
          className="btn-ghost full"
          onClick={onOpenChat}
        >
          <Sparkles size={15} />
          Ask the assistant to
          revise this letter
        </button>
      </div>

      <div className="footer">
        <button
          className="btn-primary"
          onClick={() =>
            onSave(currentLetter)
          }
        >
          <Send size={16} />

          {saved
            ? "Saved to history"
            : "Save to history"}
        </button>
      </div>
    </div>
  );
}

/* ================================================================
   CHAT
================================================================ */

function ChatBubble({
  msg,
}) {
  const isUser =
    msg.role === "user";

  return (
    <div
      className={
        "chat-row" +
        (isUser
          ? " chat-row-user"
          : "")
      }
    >
      <div
        className={
          "chat-bubble" +
          (isUser
            ? " chat-bubble-user"
            : "")
        }
      >
        <p
          style={{
            margin: 0,
            whiteSpace:
              "pre-wrap",
          }}
        >
          {msg.text}
        </p>

        {msg.letterUpdate && (
          <div className="chat-letter-badge">
            <Check size={11} />
            Updated your letter
          </div>
        )}
      </div>
    </div>
  );
}

function ChatScreen({
  title,
  subtitle,
  messages,
  busy,
  error,
  onSend,
  onBack,
}) {
  const [input, setInput] =
    useState("");

  const listRef =
    useRef(null);

  useEffect(() => {
    listRef.current?.scrollTo({
      top:
        listRef.current
          .scrollHeight,
      behavior: "smooth",
    });
  }, [
    messages.length,
    busy,
  ]);

  const send = () => {
    const text =
      input.trim();

    if (!text || busy) {
      return;
    }

    setInput("");

    onSend(text);
  };

  return (
    <div className="screen">
      <TopBar
        title={title}
        onBack={onBack}
      />

      <div
        className="chat-list"
        ref={listRef}
      >
        {subtitle && (
          <p
            className="hint"
            style={{
              padding:
                "0 4px",
            }}
          >
            {subtitle}
          </p>
        )}

        {messages.length ===
          0 &&
          !busy && (
            <EmptyState
              icon={
                <MessageCircle
                  size={28}
                />
              }
              title="Ask about this complaint"
              body="Ask a question about your rights or next steps, or ask me to tighten, soften, or add something to your letter."
            />
          )}

        {messages.map(
          (message) => (
            <ChatBubble
              key={
                message.id
              }
              msg={message}
            />
          )
        )}

        {busy && (
          <div className="chat-row">
            <div className="chat-bubble chat-bubble-typing">
              <Loader2
                size={14}
                className="spin"
              />
              Thinking…
            </div>
          </div>
        )}

        {error && (
          <div className="chat-row">
            <div className="chat-bubble chat-bubble-error">
              <AlertTriangle
                size={13}
              />
              {error}
            </div>
          </div>
        )}
      </div>

      <div className="chat-input-row">
        <textarea
          className="chat-input"
          rows={1}
          placeholder="Ask a question, or ask for a change…"
          value={input}
          onChange={(event) =>
            setInput(
              event.target.value
            )
          }
          onKeyDown={(event) => {
            if (
              event.key ===
                "Enter" &&
              !event.shiftKey
            ) {
              event.preventDefault();
              send();
            }
          }}
        />

        <button
          className="chat-send"
          disabled={
            !input.trim() ||
            busy
          }
          onClick={send}
          aria-label="Send"
        >
          <Send size={17} />
        </button>
      </div>
    </div>
  );
}

/* ================================================================
   DETAIL
================================================================ */

function DetailScreen({
  complaint,
  settings,
  onBack,
  onDelete,
  onUpdate,
  onOpenImage,
  onOpenChat,
}) {
  const result =
    complaint.result || {};

  const catMeta =
    CATEGORY_META[
      result.classification
    ] || {
      color: "#8A8377",
      label:
        result.classification ||
        "Complaint",
    };

  const chatCount =
    complaint.chatHistory
      ?.length || 0;

  const [copied, setCopied] =
    useState(false);

  const [status, setStatus] =
    useState(
      complaint.status ||
        "Filed"
    );

  const [followUpDate, setFollowUpDate] =
    useState(
      complaint.followUpDate ||
        ""
    );

  const [followUpNotes, setFollowUpNotes] =
    useState(
      complaint.followUpNotes ||
        ""
    );

  const [savedFlash, setSavedFlash] =
    useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `Subject: ${
          result.letter
            ?.subject || ""
        }\n\n${
          result.letter
            ?.body || ""
        }`
      );

      setCopied(true);

      setTimeout(
        () => setCopied(false),
        1800
      );
    } catch {}
  };

  const persist = (
    patch = {}
  ) => {
    const updated = {
      ...complaint,
      status,
      followUpDate,
      followUpNotes,
      ...patch,
    };

    onUpdate(updated);

    setSavedFlash(true);

    setTimeout(
      () => setSavedFlash(false),
      1200
    );
  };

  return (
    <div className="screen">
      <TopBar
        title="Complaint"
        onBack={onBack}
        right={
          <div
            style={{
              display: "flex",
              gap: 4,
            }}
          >
            <button
              className="icon-btn"
              onClick={onOpenChat}
              aria-label="Continue chat"
            >
              <MessageCircle
                size={17}
              />

              {chatCount > 0 && (
                <span className="badge">
                  {chatCount}
                </span>
              )}
            </button>

            <button
              className="icon-btn"
              onClick={() =>
                onDelete(
                  complaint.id
                )
              }
              aria-label="Delete"
            >
              <Trash2 size={17} />
            </button>
          </div>
        }
      />

      <div className="content">
        <PillTag
          text={catMeta.label}
          color={catMeta.color}
        />

        <div className="detail-title">
          {result.text
            ?.product ||
            result.bill
              ?.product ||
            "Complaint"}
        </div>

        <div className="detail-date">
          {new Date(
            complaint.createdAt
          ).toLocaleString()}
        </div>

        <EvidenceThumbs
          billSrc={
            complaint.billImage
          }
          productSrc={
            complaint.productImage
          }
          onOpen={onOpenImage}
        />

        <div className="section">
          <div className="section-title">
            Status
          </div>

          <div className="segmented">
            {Object.keys(
              STATUS_META
            ).map((item) => (
              <button
                key={item}
                className={
                  "seg-btn" +
                  (status === item
                    ? " active"
                    : "")
                }
                style={
                  status === item
                    ? {
                        background:
                          STATUS_META[
                            item
                          ].color,
                        borderColor:
                          STATUS_META[
                            item
                          ].color,
                      }
                    : {}
                }
                onClick={() => {
                  setStatus(item);
                  persist({
                    status:
                      item,
                  });
                }}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="section">
          <div className="section-title">
            Follow-up reminder
          </div>

          <div className="card">
            <div className="field-label">
              Next follow-up date
            </div>

            <input
              type="date"
              className="text-input"
              value={
                followUpDate
              }
              onChange={(event) =>
                setFollowUpDate(
                  event.target.value
                )
              }
              onBlur={() =>
                persist({})
              }
            />

            <div
              className="field-label"
              style={{
                marginTop: 12,
              }}
            >
              Notes
            </div>

            <textarea
              className="textarea"
              rows={3}
              placeholder="e.g. Call the seller back if no refund posts by this date."
              value={
                followUpNotes
              }
              onChange={(event) =>
                setFollowUpNotes(
                  event.target.value
                )
              }
              onBlur={() =>
                persist({})
              }
            />

            <button
              className="btn-ghost full"
              onClick={() =>
                persist({})
              }
            >
              <Check size={14} />

              {savedFlash
                ? "Saved"
                : "Save follow-up"}
            </button>
          </div>
        </div>

        <div className="section">
          <div className="section-title">
            Your description
          </div>

          <div className="card">
            <p className="explain">
              {complaint.text}
            </p>
          </div>
        </div>

        <div className="section">
          <div className="section-title">
            Evidence consistency
          </div>

          <ConsistencyPanel
            consistency={
              result.consistency ||
              {}
            }
            settings={settings}
          />
        </div>

        <div className="section">
          <div className="section-title">
            Guidance
          </div>

          <div className="card">
            <ul className="guidance-list">
              {safeArray(
                result.guidance
                  ?.rights
              ).map(
                (right, index) => (
                  <li key={index}>
                    <CheckCircle2
                      size={15}
                      color="#2F6F5E"
                    />
                    <span>
                      {right}
                    </span>
                  </li>
                )
              )}
            </ul>
          </div>
        </div>

        <div className="section">
          <div className="section-title">
            Letter
          </div>

          <div className="letter-card">
            <div className="field-label">
              {result.letter
                ?.subject}
            </div>

            <p
              className="explain"
              style={{
                whiteSpace:
                  "pre-wrap",
              }}
            >
              {result.letter
                ?.body}
            </p>
          </div>

          <button
            className="btn-ghost full"
            onClick={copy}
          >
            <Copy size={15} />

            {copied
              ? "Copied"
              : "Copy letter"}
          </button>

          <button
            className="btn-ghost full"
            onClick={onOpenChat}
          >
            <MessageCircle
              size={15}
            />

            {chatCount > 0
              ? "Continue the conversation"
              : "Ask the assistant about this"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ================================================================
   SETTINGS
================================================================ */

function SettingsScreen({
  settings,
  onChange,
  onBack,
}) {
  const [notifStatus, setNotifStatus] =
    useState(
      typeof Notification !==
        "undefined"
        ? Notification.permission
        : "unsupported"
    );

  const setWeight = (
    key,
    value
  ) => {
    onChange({
      ...settings,
      weights: {
        ...settings.weights,
        [key]: Number(value),
      },
    });
  };

  const normSum =
    Number(settings.weights.w1) +
    Number(settings.weights.w2) +
    Number(settings.weights.w3);

  const resetWeights = () => {
    onChange({
      ...settings,
      weights: {
        w1: 34,
        w2: 33,
        w3: 33,
      },
    });
  };

  const requestNotifs =
    async () => {
      try {
        if (
          typeof Notification ===
          "undefined"
        ) {
          setNotifStatus(
            "unsupported"
          );
          return;
        }

        const permission =
          await Notification.requestPermission();

        setNotifStatus(
          permission
        );

        onChange({
          ...settings,
          notificationsEnabled:
            permission ===
            "granted",
        });
      } catch {
        setNotifStatus(
          "unsupported"
        );
      }
    };

  return (
    <div className="screen">
      <TopBar
        title="Settings"
        onBack={onBack}
      />

      <div className="content">
        <div
          className="section"
          style={{
            paddingTop: 0,
          }}
        >
          <div className="section-title">
            Consistency formula
            weights
          </div>

          <p className="hint">
            Tune how much each
            evidence pair counts
            toward C_E. The app
            automatically normalizes
            the values.
          </p>

          <div className="card">
            {[
              [
                "w1",
                "Description ↔ Product photo",
              ],
              [
                "w2",
                "Description ↔ Bill",
              ],
              [
                "w3",
                "Bill ↔ Product photo",
              ],
            ].map(
              ([key, label]) => (
                <div
                  key={key}
                  className="weight-row"
                >
                  <div className="weight-label">
                    <span>
                      {label}
                    </span>

                    <span>
                      {Math.round(
                        (settings.weights[
                          key
                        ] /
                          (normSum ||
                            1)) *
                          100
                      )}
                      %
                    </span>
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={
                      settings
                        .weights[
                        key
                      ]
                    }
                    onChange={(
                      event
                    ) =>
                      setWeight(
                        key,
                        event.target
                          .value
                      )
                    }
                    className="slider"
                  />
                </div>
              )
            )}

            <button
              className="btn-ghost full"
              onClick={
                resetWeights
              }
            >
              <RotateCcw
                size={14}
              />
              Reset to equal
              thirds
            </button>
          </div>
        </div>

        <div className="section">
          <div className="section-title">
            Outcome thresholds
          </div>

          <p className="hint">
            Minimum C_E score to
            land in each bucket.
          </p>

          <div className="card">
            {[
              [
                "supporting",
                "Supporting ≥",
              ],
              [
                "partial",
                "Partially Supporting ≥",
              ],
              [
                "insufficient",
                "Insufficient Evidence ≥",
              ],
            ].map(
              ([key, label]) => (
                <div
                  key={key}
                  className="weight-row"
                >
                  <div className="weight-label">
                    <span>
                      {label}
                    </span>

                    <span>
                      {
                        settings
                          .thresholds[
                          key
                        ]
                      }
                      %
                    </span>
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={
                      settings
                        .thresholds[
                        key
                      ]
                    }
                    onChange={(
                      event
                    ) =>
                      onChange({
                        ...settings,
                        thresholds:
                          {
                            ...settings.thresholds,
                            [key]: Number(
                              event
                                .target
                                .value
                            ),
                          },
                      })
                    }
                    className="slider"
                  />
                </div>
              )
            )}

            <p className="ai-caveat">
              Below the lowest
              threshold, evidence is
              treated as Potentially
              Inconsistent.
            </p>
          </div>
        </div>

        <div className="section">
          <div className="section-title">
            Reminders
          </div>

          <div className="card">
            <div className="field-label">
              Browser notifications
            </div>

            <p
              className="explain"
              style={{
                marginTop: 0,
              }}
            >
              {notifStatus ===
              "granted"
                ? "Enabled — Redress will notify you as warranty and follow-up dates approach."
                : notifStatus ===
                  "denied"
                ? "Blocked in this browser. Enable notifications for this site."
                : notifStatus ===
                  "unsupported"
                ? "Not available in this browser. In-app reminders still work."
                : "Not enabled yet."}
            </p>

            {notifStatus !==
              "granted" &&
              notifStatus !==
                "unsupported" && (
                <button
                  className="btn-primary"
                  onClick={
                    requestNotifs
                  }
                >
                  <Bell size={15} />
                  Enable
                  notifications
                </button>
              )}

            <div
              className="field-label"
              style={{
                marginTop: 16,
              }}
            >
              Remind me this many
              days ahead
            </div>

            <div className="segmented">
              {[7, 14, 30].map(
                (days) => (
                  <button
                    key={days}
                    className={
                      "seg-btn" +
                      (settings.leadDays ===
                      days
                        ? " active"
                        : "")
                    }
                    style={
                      settings.leadDays ===
                      days
                        ? {
                            background:
                              "#2F6F5E",
                            borderColor:
                              "#2F6F5E",
                          }
                        : {}
                    }
                    onClick={() =>
                      onChange({
                        ...settings,
                        leadDays:
                          days,
                      })
                    }
                  >
                    {days} days
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================================================================
   REMINDERS
================================================================ */

function RemindersScreen({
  reminders,
  complaints,
  onOpen,
  onBack,
}) {
  return (
    <div className="screen">
      <TopBar
        title="Reminders"
        onBack={onBack}
      />

      <div className="content">
        {reminders.length ===
        0 ? (
          <EmptyState
            icon={
              <Bell size={28} />
            }
            title="Nothing due"
            body="Warranty and follow-up dates you set will show up here as they approach."
          />
        ) : (
          <div className="complaint-list">
            {reminders.map(
              (reminder) => {
                const complaint =
                  complaints.find(
                    (item) =>
                      item.id ===
                      reminder.complaintId
                  );

                const overdue =
                  reminder.du < 0;

                return (
                  <div
                    className="complaint-row"
                    key={
                      reminder.id
                    }
                    onClick={() =>
                      complaint &&
                      onOpen(
                        complaint
                      )
                    }
                  >
                    <div
                      className="tab"
                      style={{
                        background:
                          overdue
                            ? "#B0472E"
                            : "#C89B3C",
                      }}
                    />

                    <div className="complaint-row-body">
                      <div className="complaint-row-top">
                        <span className="complaint-row-title">
                          {
                            reminder.type
                          }
                          {" · "}
                          {
                            reminder.label
                          }
                        </span>

                        <ChevronRight
                          size={16}
                          color="#8A8377"
                        />
                      </div>

                      <div
                        className="complaint-row-meta"
                        style={{
                          marginTop: 6,
                        }}
                      >
                        <PillTag
                          text={
                            overdue
                              ? `${Math.abs(
                                  reminder.du
                                )}d overdue`
                              : reminder.du ===
                                0
                              ? "Today"
                              : `in ${reminder.du}d`
                          }
                          color={
                            overdue
                              ? "#B0472E"
                              : "#C89B3C"
                          }
                        />

                        <span className="complaint-row-date">
                          {reminder.date.toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ================================================================
   ROOT APP
================================================================ */

const BLANK_DRAFT = {
  text: "",
  bill: null,
  product: null,
};

export default function App() {
  const [ready, setReady] =
    useState(false);

  const [profile, setProfile] =
    useState(null);

  const [credential, setCredential] =
    useState(null);

  const [authenticated, setAuthenticated] =
    useState(false);

  const [settings, setSettings] =
    useState(DEFAULT_SETTINGS);

  const [complaints, setComplaints] =
    useState([]);

  const [screen, setScreen] =
    useState("dashboard");

  const [draft, setDraft] =
    useState(BLANK_DRAFT);

  const [analysis, setAnalysis] =
    useState(null);

  const [error, setError] =
    useState(null);

  const [invalidReason, setInvalidReason] =
    useState(null);

  const [activeComplaint, setActiveComplaint] =
    useState(null);

  const [savedFlag, setSavedFlag] =
    useState(false);

  const [overlayImg, setOverlayImg] =
    useState(null);

  const [letterDraft, setLetterDraft] =
    useState(null);

  const [letterChat, setLetterChat] =
    useState([]);

  const [chatBusy, setChatBusy] =
    useState(false);

  const [chatError, setChatError] =
    useState(null);

  const notifiedRef =
    useRef(new Set());

  /* --------------------------------------------------------------
     INITIAL LOAD
  -------------------------------------------------------------- */

  useEffect(() => {
    const load = () => {
      const storedProfile =
        getJSON(
          "profile",
          null
        );

      const storedCredential =
        getJSON(
          "credential",
          null
        );

      const storedSettings =
        getJSON(
          "settings",
          DEFAULT_SETTINGS
        );

      const storedComplaints =
        loadComplaints();

      setProfile(
        storedProfile
      );

      setCredential(
        storedCredential
      );

      setSettings({
        ...DEFAULT_SETTINGS,
        ...storedSettings,
        weights: {
          ...DEFAULT_SETTINGS.weights,
          ...(storedSettings?.weights ||
            {}),
        },
        thresholds: {
          ...DEFAULT_SETTINGS.thresholds,
          ...(storedSettings?.thresholds ||
            {}),
        },
      });

      setComplaints(
        storedComplaints
      );

      setReady(true);
    };

    load();
  }, []);

  /* --------------------------------------------------------------
     SETTINGS
  -------------------------------------------------------------- */

  const updateSettings =
    useCallback((next) => {
      setSettings(next);
      setJSON(
        "settings",
        next
      );
    }, []);

  /* --------------------------------------------------------------
     REMINDERS
  -------------------------------------------------------------- */

  const reminders =
    buildReminders(
      complaints,
      settings.leadDays
    );

  useEffect(() => {
    if (
      !authenticated ||
      !settings.notificationsEnabled ||
      typeof Notification ===
        "undefined" ||
      Notification.permission !==
        "granted"
    ) {
      return;
    }

    reminders.forEach(
      (reminder) => {
        if (
          !notifiedRef.current.has(
            reminder.id
          )
        ) {
          notifiedRef.current.add(
            reminder.id
          );

          try {
            new Notification(
              "Redress reminder",
              {
                body: `${reminder.type} for ${reminder.label} — ${
                  reminder.du < 0
                    ? `${Math.abs(
                        reminder.du
                      )} day(s) overdue`
                    : reminder.du ===
                      0
                    ? "due today"
                    : `due in ${reminder.du} day(s)`
                }.`,
              }
            );
          } catch {}
        }
      }
    );
  }, [
    reminders,
    authenticated,
    settings.notificationsEnabled,
  ]);

  /* --------------------------------------------------------------
     ANALYSIS
  -------------------------------------------------------------- */

  const runAnalysis =
    useCallback(
      async (currentDraft) => {
        setScreen("analyzing");
        setError(null);
        setInvalidReason(null);

        try {
          const result =
            await analyzeComplaint({
              text:
                currentDraft.text,
              bill:
                currentDraft.bill,
              product:
                currentDraft.product,
            });

          if (
            result?.validity &&
            result.validity
              .isValid === false
          ) {
            setInvalidReason(
              result.validity
                .reason ||
                "This doesn't look like a complete consumer complaint yet."
            );

            return;
          }

          setAnalysis(result);

          setLetterDraft(
            result.letter
          );

          setScreen(
            "evidence"
          );
        } catch (analysisError) {
          setError(
            analysisError.message ||
              "The analysis engine could not process this request."
          );
        }
      },
      []
    );

  /* --------------------------------------------------------------
     RESET
  -------------------------------------------------------------- */

  const resetFlow =
    useCallback(() => {
      setDraft({
        ...BLANK_DRAFT,
      });

      setAnalysis(null);
      setError(null);
      setInvalidReason(null);
      setSavedFlag(false);
      setLetterDraft(null);
      setLetterChat([]);
      setChatError(null);
    }, []);

  /* --------------------------------------------------------------
     FLAGGED ANALYSIS
  -------------------------------------------------------------- */

  const analysisCE =
    analysis
      ? computeCE(
          analysis.consistency,
          settings.weights
        )
      : null;

  const analysisFlagged =
    Boolean(analysis) &&
    (
      analysis.consistency
        ?.overall ===
        "Potentially Inconsistent" ||
      bucketFromCE(
        analysisCE,
        settings.thresholds
      ) ===
        "Potentially Inconsistent"
    );

  /* --------------------------------------------------------------
     SAVE COMPLAINT
  -------------------------------------------------------------- */

  const handleSaveLetter =
    useCallback(
      (letter) => {
        if (!analysis) {
          return;
        }

        const ce =
          computeCE(
            analysis.consistency,
            settings.weights
          );

        const complaint = {
          id: uid(),

          text:
            draft.text,

          billImage:
            draft.bill
              ?.previewUrl ||
            null,

          productImage:
            draft.product
              ?.previewUrl ||
            null,

          createdAt:
            Date.now(),

          status: "Filed",

          followUpDate: "",

          followUpNotes: "",

          chatHistory:
            letterChat,

          result: {
            ...analysis,

            letter: {
              subject:
                letter?.subject ||
                "",
              body:
                letter?.body ||
                "",
            },

            consistency: {
              ...analysis.consistency,

              computedCE: ce,

              computedBucket:
                bucketFromCE(
                  ce,
                  settings.thresholds
                ),
            },
          },
        };

        saveComplaint(
          complaint
        );

        setComplaints(
          loadComplaints()
        );

        setSavedFlag(true);

        setTimeout(() => {
          resetFlow();
          setScreen(
            "dashboard"
          );
        }, 700);
      },
      [
        analysis,
        draft,
        letterChat,
        settings,
        resetFlow,
      ]
    );

  /* --------------------------------------------------------------
     UPDATE COMPLAINT
  -------------------------------------------------------------- */

  const handleUpdateComplaint =
    useCallback(
      (updated) => {
        saveComplaint(
          updated
        );

        const refreshed =
          loadComplaints();

        setComplaints(
          refreshed
        );

        setActiveComplaint(
          refreshed.find(
            (item) =>
              item.id ===
              updated.id
          ) || null
        );
      },
      []
    );

  /* --------------------------------------------------------------
     DELETE
  -------------------------------------------------------------- */

  const handleDelete =
    useCallback(
      (id) => {
        const confirmed =
          window.confirm(
            "Delete this complaint permanently?"
          );

        if (!confirmed) {
          return;
        }

        deleteComplaintRec(
          id
        );

        setComplaints(
          loadComplaints()
        );

        setActiveComplaint(
          null
        );

        setScreen(
          "dashboard"
        );
      },
      []
    );

  /* --------------------------------------------------------------
     CHAT
  -------------------------------------------------------------- */

  const sendChat =
    useCallback(
      async (
        userText,
        {
          history,
          setHistory,
          context,
          onLetterUpdate,
          onDone,
        }
      ) => {
        const userMessage = {
          id: uid(),
          role: "user",
          text: userText,
        };

        const withUser = [
          ...history,
          userMessage,
        ];

        setHistory(
          withUser
        );

        setChatBusy(true);
        setChatError(null);

        try {
          const result =
            await chatWithAssistant(
              withUser,
              context
            );

          const assistantMessage =
            {
              id: uid(),
              role: "assistant",
              text:
                result.reply,
              raw:
                result.raw,
              letterUpdate:
                Boolean(
                  result.letterUpdate
                ),
            };

          const fullHistory = [
            ...withUser,
            assistantMessage,
          ];

          setHistory(
            fullHistory
          );

          if (
            result.letterUpdate
          ) {
            onLetterUpdate?.(
              result.letterUpdate
            );
          }

          if (onDone) {
            await onDone(
              fullHistory,
              result.letterUpdate
            );
          }
        } catch (chatException) {
          setChatError(
            chatException.message ||
              "Couldn't send that. Please try again."
          );
        } finally {
          setChatBusy(false);
        }
      },
      []
    );

  /* --------------------------------------------------------------
     LETTER CHAT
  -------------------------------------------------------------- */

  const sendLetterChat =
    useCallback(
      (text) => {
        sendChat(text, {
          history:
            letterChat,

          setHistory:
            setLetterChat,

          context: {
            text:
              draft.text,

            classification:
              analysis?.classification,

            bill:
              analysis?.bill,

            image:
              analysis?.image,

            consistency:
              analysis?.consistency,

            letter:
              letterDraft ||
              analysis?.letter,
          },

          onLetterUpdate:
            (updatedLetter) =>
              setLetterDraft(
                updatedLetter
              ),
        });
      },
      [
        sendChat,
        letterChat,
        draft.text,
        analysis,
        letterDraft,
      ]
    );

  /* --------------------------------------------------------------
     DETAIL CHAT
  -------------------------------------------------------------- */

  const sendDetailChat =
    useCallback(
      (text) => {
        if (!activeComplaint) {
          return;
        }

        sendChat(text, {
          history:
            activeComplaint.chatHistory ||
            [],

          setHistory:
            (history) =>
              setActiveComplaint(
                (current) =>
                  current
                    ? {
                        ...current,
                        chatHistory:
                          history,
                      }
                    : current
              ),

          context: {
            text:
              activeComplaint.text,

            classification:
              activeComplaint
                .result
                ?.classification,

            bill:
              activeComplaint
                .result
                ?.bill,

            image:
              activeComplaint
                .result
                ?.image,

            consistency:
              activeComplaint
                .result
                ?.consistency,

            letter:
              activeComplaint
                .result
                ?.letter,
          },

          onLetterUpdate:
            (updatedLetter) =>
              setActiveComplaint(
                (current) =>
                  current
                    ? {
                        ...current,
                        result: {
                          ...current.result,
                          letter:
                            updatedLetter,
                        },
                      }
                    : current
              ),

          onDone:
            async (
              fullHistory,
              letterUpdate
            ) => {
              if (
                !activeComplaint
              ) {
                return;
              }

              const updated = {
                ...activeComplaint,

                chatHistory:
                  fullHistory,

                result:
                  letterUpdate
                    ? {
                        ...activeComplaint.result,
                        letter:
                          letterUpdate,
                      }
                    : activeComplaint.result,
              };

              saveComplaint(
                updated
              );

              setActiveComplaint(
                updated
              );

              setComplaints(
                loadComplaints()
              );
            },
        });
      },
      [
        sendChat,
        activeComplaint,
      ]
    );

  /* ==============================================================
     SCREEN ROUTING
  ============================================================== */

  let body = null;

  if (!ready) {
    body = (
      <div className="screen center-loading">
        <Loader2
          size={26}
          className="spin"
        />
      </div>
    );
  } else if (
    !profile ||
    !credential
  ) {
    body = (
      <RegisterScreen
        onRegistered={({
          profile: newProfile,
          credential:
            newCredential,
        }) => {
          setProfile(
            newProfile
          );

          setCredential(
            newCredential
          );

          setAuthenticated(
            true
          );
        }}
      />
    );
  } else if (
    !authenticated
  ) {
    body = (
      <LoginScreen
        profile={profile}
        credential={credential}
        onUnlocked={() =>
          setAuthenticated(
            true
          )
        }
      />
    );
  } else {
    switch (screen) {
      case "dashboard":
        body = (
          <DashboardScreen
            profile={profile}
            complaints={
              complaints
            }
            reminders={
              reminders
            }
            onNew={() => {
              resetFlow();
              setScreen(
                "describe"
              );
            }}
            onOpen={(
              complaint
            ) => {
              setActiveComplaint(
                complaint
              );

              setScreen(
                "detail"
              );
            }}
            onSettings={() =>
              setScreen(
                "settings"
              )
            }
            onReminders={() =>
              setScreen(
                "reminders"
              )
            }
          />
        );
        break;

      case "describe":
        body = (
          <DescribeScreen
            draft={draft}
            setDraft={setDraft}
            onBack={() =>
              setScreen(
                "dashboard"
              )
            }
            onNext={() =>
              setScreen("bill")
            }
          />
        );
        break;

      case "bill":
        body = (
          <UploadScreen
            title="Upload your bill"
            stepIndex={2}
            hint="A photo of the invoice or receipt. Redress reads the product, seller, date, price, invoice number, and warranty — optional, but it strengthens your case."
            icon={
              <Receipt size={30} />
            }
            existing={
              draft.bill
            }
            onPick={(payload) =>
              setDraft(
                (current) => ({
                  ...current,
                  bill: payload,
                })
              )
            }
            onSkip={() =>
              setScreen(
                "product"
              )
            }
            onNext={() =>
              setScreen(
                "product"
              )
            }
            onBack={() =>
              setScreen(
                "describe"
              )
            }
          />
        );
        break;

      case "product":
        body = (
          <UploadScreen
            title="Photo of the product"
            stepIndex={3}
            hint="A clear photo of the item, showing the issue if it's visible. Also optional."
            icon={
              <Camera size={30} />
            }
            existing={
              draft.product
            }
            onPick={(payload) =>
              setDraft(
                (current) => ({
                  ...current,
                  product:
                    payload,
                })
              )
            }
            onSkip={() =>
              runAnalysis(
                draft
              )
            }
            onNext={() =>
              runAnalysis(
                draft
              )
            }
            onBack={() =>
              setScreen(
                "bill"
              )
            }
          />
        );
        break;

      case "analyzing":
        body = (
          <AnalyzingScreen
            error={error}
            invalidReason={
              invalidReason
            }
            onRetry={() =>
              runAnalysis(
                draft
              )
            }
            onEditDescription={() => {
              setError(null);
              setInvalidReason(
                null
              );
              setScreen(
                "describe"
              );
            }}
            onBack={() => {
              setError(null);
              setInvalidReason(
                null
              );
              setScreen(
                "product"
              );
            }}
          />
        );
        break;

      case "evidence":
        body = analysis ? (
          <EvidenceScreen
            result={analysis}
            draft={draft}
            settings={settings}
            onBack={() =>
              setScreen(
                "product"
              )
            }
            onNext={() =>
              setScreen(
                "guidance"
              )
            }
            onOpenImage={
              setOverlayImg
            }
          />
        ) : null;
        break;

      case "guidance":
        body = analysis ? (
          <GuidanceScreen
            result={analysis}
            flagged={
              analysisFlagged
            }
            onBack={() =>
              setScreen(
                "evidence"
              )
            }
            onNext={() =>
              setScreen(
                "letter"
              )
            }
          />
        ) : null;
        break;

      case "letter":
        body = analysis ? (
          <LetterScreen
            letter={
              letterDraft ||
              analysis.letter
            }
            onChange={
              setLetterDraft
            }
            flagged={
              analysisFlagged
            }
            saved={
              savedFlag
            }
            onBack={() =>
              setScreen(
                "guidance"
              )
            }
            onSave={
              handleSaveLetter
            }
            onOpenChat={() => {
              setChatError(
                null
              );

              setScreen(
                "letterChat"
              );
            }}
            chatCount={
              letterChat.length
            }
          />
        ) : null;
        break;

      case "letterChat":
        body = (
          <ChatScreen
            title="Chat about this complaint"
            subtitle="This conversation carries over once you save your letter."
            messages={
              letterChat
            }
            busy={
              chatBusy
            }
            error={
              chatError
            }
            onSend={
              sendLetterChat
            }
            onBack={() =>
              setScreen(
                "letter"
              )
            }
          />
        );
        break;

      case "detail":
        body =
          activeComplaint ? (
            <DetailScreen
              complaint={
                activeComplaint
              }
              settings={
                settings
              }
              onBack={() => {
                setActiveComplaint(
                  null
                );

                setScreen(
                  "dashboard"
                );
              }}
              onDelete={
                handleDelete
              }
              onUpdate={
                handleUpdateComplaint
              }
              onOpenImage={
                setOverlayImg
              }
              onOpenChat={() => {
                setChatError(
                  null
                );

                setScreen(
                  "detailChat"
                );
              }}
            />
          ) : null;
        break;

      case "detailChat":
        body =
          activeComplaint ? (
            <ChatScreen
              title="Chat about this complaint"
              messages={
                activeComplaint.chatHistory ||
                []
              }
              busy={
                chatBusy
              }
              error={
                chatError
              }
              onSend={
                sendDetailChat
              }
              onBack={() =>
                setScreen(
                  "detail"
                )
              }
            />
          ) : null;
        break;

      case "settings":
        body = (
          <SettingsScreen
            settings={
              settings
            }
            onChange={
              updateSettings
            }
            onBack={() =>
              setScreen(
                "dashboard"
              )
            }
          />
        );
        break;

      case "reminders":
        body = (
          <RemindersScreen
            reminders={
              reminders
            }
            complaints={
              complaints
            }
            onOpen={(
              complaint
            ) => {
              setActiveComplaint(
                complaint
              );

              setScreen(
                "detail"
              );
            }}
            onBack={() =>
              setScreen(
                "dashboard"
              )
            }
          />
        );
        break;

      default:
        body = null;
    }
  }

  const showBottomNav =
    ready &&
    profile &&
    credential &&
    authenticated &&
    [
      "dashboard",
      "detail",
      "settings",
      "reminders",
    ].includes(screen);

  return (
    <div className="app-outer">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,400;8..60,600;8..60,700&family=Inter:wght@400;500;600;700&display=swap');

        * {
          box-sizing: border-box;
        }

        html,
        body,
        #root {
          margin: 0;
          min-height: 100%;
        }

        body {
          background: #DAD4C4;
        }

        button,
        input,
        textarea {
          font: inherit;
        }

        button {
          -webkit-tap-highlight-color: transparent;
        }

        .app-outer {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #DAD4C4;
          font-family: 'Inter', sans-serif;
          padding: 24px 0;
        }

        .phone {
          width: 390px;
          max-width: 100vw;
          height: 800px;
          max-height: 92vh;
          background: #EFEBE1;
          border-radius: 34px;
          border: 1px solid #C6C0B2;
          box-shadow: 0 30px 60px -20px rgba(30,42,50,0.35);
          overflow: hidden;
          display: flex;
          flex-direction: column;
          position: relative;
        }

        .screen {
          flex: 1;
          display: flex;
          flex-direction: column;
          overflow-y: auto;
          color: #1E2A32;
          min-height: 0;
        }

        .center-loading {
          align-items: center;
          justify-content: center;
        }

        .topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 18px 12px 10px;
          flex-shrink: 0;
        }

        .topbar-side {
          width: 60px;
          display: flex;
          align-items: center;
        }

        .topbar-title {
          font-family: 'Source Serif 4', serif;
          font-weight: 600;
          font-size: 17px;
        }

        .icon-btn {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          border: none;
          background: transparent;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #1E2A32;
          cursor: pointer;
          position: relative;
        }

        .icon-btn:hover {
          background: #E2DCCC;
        }

        .dash-icon-btn {
          background: #FBF9F3;
          border: 1px solid #E4DFCF;
        }

        .badge {
          position: absolute;
          top: -3px;
          right: -3px;
          background: #B0472E;
          color: #fff;
          font-size: 9.5px;
          font-weight: 700;
          min-width: 15px;
          height: 15px;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 0 3px;
        }

        .content {
          padding: 4px 20px 20px;
          flex: 1;
        }

        .footer {
          padding: 14px 20px 22px;
          flex-shrink: 0;
          border-top: 1px solid #DED8C8;
          background: #EFEBE1;
        }

        .footer-split {
          display: flex;
          gap: 10px;
        }

        .footer-split .btn-primary,
        .footer-split .btn-ghost {
          flex: 1;
        }

        .btn-primary {
          width: 100%;
          padding: 13px 16px;
          border-radius: 12px;
          border: none;
          background: #2F6F5E;
          color: #F5F2E8;
          font-weight: 600;
          font-size: 14.5px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }

        .btn-primary:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }

        .btn-primary:not(:disabled):active {
          opacity: 0.85;
        }

        .btn-ghost {
          padding: 12px 16px;
          border-radius: 12px;
          border: 1px solid #C6C0B2;
          background: transparent;
          color: #1E2A32;
          font-weight: 600;
          font-size: 14px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        }

        .btn-ghost.full {
          width: 100%;
          margin-top: 10px;
        }

        .link-btn {
          margin-top: 10px;
          background: none;
          border: none;
          color: #2F6F5E;
          font-weight: 600;
          font-size: 13.5px;
          cursor: pointer;
          align-self: center;
        }

        .text-input {
          width: 100%;
          padding: 12px 14px;
          border-radius: 10px;
          border: 1px solid #C6C0B2;
          background: #FBF9F3;
          font-size: 14.5px;
          font-family: inherit;
          color: #1E2A32;
        }

        .text-input:focus,
        .textarea:focus {
          outline: 2px solid #2F6F5E;
          outline-offset: 1px;
        }

        .textarea {
          width: 100%;
          padding: 13px 14px;
          border-radius: 12px;
          border: 1px solid #C6C0B2;
          background: #FBF9F3;
          font-size: 14.5px;
          font-family: inherit;
          color: #1E2A32;
          resize: none;
          line-height: 1.5;
        }

        .letter-body {
          font-family: 'Source Serif 4', serif;
          font-size: 14px;
        }

        .field-label {
          font-weight: 600;
          font-size: 13.5px;
          margin-bottom: 8px;
          color: #1E2A32;
        }

        .hint {
          font-size: 13px;
          color: #5B5647;
          line-height: 1.55;
          margin: 4px 0 16px;
        }

        .progress {
          display: flex;
          gap: 5px;
          padding: 0 20px 14px;
          flex-shrink: 0;
        }

        .progress-seg {
          flex: 1;
          height: 3px;
          border-radius: 3px;
          background: #DAD4C4;
        }

        .progress-seg.filled {
          background: #2F6F5E;
        }

        .auth-screen {
          justify-content: flex-end;
        }

        .auth-hero {
          flex: 1;
          background: #1E2A32;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 40px 30px;
        }

        .brand {
          font-family: 'Source Serif 4', serif;
          font-size: 30px;
          color: #EFEBE1;
          font-weight: 700;
        }

        .brand-tag {
          color: #A9B4B9;
          font-size: 13px;
          text-align: center;
        }

        .auth-card {
          padding: 26px 22px 30px;
          display: flex;
          flex-direction: column;
        }

        .auth-note {
          font-size: 12px;
          color: #5B5647;
          margin: 10px 0 20px;
          line-height: 1.5;
        }

        .auth-fallback-note {
          font-size: 11.5px;
          color: #8A8377;
          text-align: center;
          margin-top: 12px;
          line-height: 1.5;
        }

        .unlock-icon {
          width: 64px;
          height: 64px;
          border-radius: 50%;
          background: #FBF9F3;
          border: 1.5px solid #C6C0B2;
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto;
        }

        .dash-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          padding: 22px 20px 6px;
        }

        .dash-greeting {
          font-family: 'Source Serif 4', serif;
          font-size: 22px;
          font-weight: 600;
        }

        .dash-sub {
          font-size: 13px;
          color: #5B5647;
          margin-top: 2px;
        }

        .dash-actions {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .fab {
          width: 44px;
          height: 44px;
          border-radius: 13px;
          border: none;
          background: #2F6F5E;
          color: #F5F2E8;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          box-shadow: 0 6px 14px -4px rgba(47,111,94,0.5);
        }

        .section {
          padding: 18px 20px 0;
        }

        .section-title {
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.2px;
          color: #5B5647;
          display: flex;
          align-items: center;
          gap: 6px;
          margin-bottom: 10px;
        }

        .reminder-strip {
          display: flex;
          gap: 10px;
          overflow-x: auto;
          padding-bottom: 4px;
        }

        .reminder-card {
          flex-shrink: 0;
          min-width: 150px;
          padding: 12px 13px;
          border-radius: 12px;
          background: #FBF9F3;
          border: 1px solid #E4DFCF;
          cursor: pointer;
        }

        .reminder-label {
          font-size: 11.5px;
          color: #5B5647;
        }

        .reminder-value {
          font-family: 'Source Serif 4', serif;
          font-size: 15px;
          font-weight: 600;
          margin-top: 3px;
        }

        .complaint-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding-bottom: 10px;
        }

        .complaint-row {
          display: flex;
          border-radius: 12px;
          background: #FBF9F3;
          border: 1px solid #E4DFCF;
          overflow: hidden;
          cursor: pointer;
        }

        .tab {
          width: 5px;
          flex-shrink: 0;
        }

        .complaint-row-body {
          flex: 1;
          padding: 12px 14px;
          min-width: 0;
        }

        .complaint-row-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .complaint-row-title {
          font-weight: 600;
          font-size: 14.5px;
        }

        .complaint-row-snip {
          font-size: 12.5px;
          color: #5B5647;
          margin-top: 3px;
        }

        .complaint-row-meta {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 8px;
          flex-wrap: wrap;
        }

        .complaint-row-date {
          font-size: 11.5px;
          color: #8A8377;
        }

        .empty {
          padding: 30px 10px 10px;
          text-align: center;
          color: #5B5647;
        }

        .empty-icon {
          color: #B7B09E;
          margin-bottom: 10px;
        }

        .empty-title {
          font-weight: 700;
          font-size: 15px;
          color: #1E2A32;
          margin-bottom: 6px;
        }

        .empty-body {
          font-size: 13px;
          line-height: 1.55;
          max-width: 260px;
          margin: 0 auto;
        }

        .upload-box {
          border: 1.5px dashed #B7B09E;
          border-radius: 16px;
          height: 220px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
          cursor: pointer;
          color: #5B5647;
          background: #FBF9F3;
          overflow: hidden;
        }

        .upload-preview {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .upload-cta {
          font-size: 13px;
          font-weight: 600;
        }

        .spin {
          animation: spin 1s linear infinite;
          color: #2F6F5E;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        .analyzing {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 30px;
        }

        .analyzing-title {
          font-family: 'Source Serif 4', serif;
          font-weight: 600;
          font-size: 18px;
          margin-top: 16px;
        }

        .analyzing-body {
          font-size: 13px;
          color: #5B5647;
          line-height: 1.55;
          margin-top: 8px;
          max-width: 260px;
        }

        .card {
          background: #FBF9F3;
          border: 1px solid #E4DFCF;
          border-radius: 13px;
          padding: 14px 15px;
          margin-bottom: 4px;
        }

        .pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 9px 3px 7px;
          border-radius: 999px;
          border: 1.2px solid;
          font-size: 11.5px;
          font-weight: 700;
          background: #FBF9F3;
          white-space: nowrap;
        }

        .pill-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
        }

        .class-banner {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 12px 14px;
          border-radius: 12px;
          border: 1.4px solid;
          background: #FBF9F3;
          font-weight: 600;
          font-size: 14.5px;
        }

        .class-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
        }

        .consist-overall {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-weight: 600;
          font-size: 13.5px;
          margin-bottom: 10px;
        }

        .consist-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 6px 0;
          border-top: 1px solid #EBE6D8;
          gap: 10px;
        }

        .consist-label {
          font-size: 12.5px;
          color: #3C3A32;
        }

        .explain {
          font-size: 12.5px;
          color: #5B5647;
          line-height: 1.55;
          margin-top: 8px;
        }

        .ai-caveat {
          font-size: 11px;
          color: #8A8377;
          font-style: italic;
          margin-top: 6px;
        }

        .kv-card .kv-row {
          display: flex;
          justify-content: space-between;
          padding: 5px 0;
          font-size: 13px;
          gap: 12px;
        }

        .kv-key {
          color: #5B5647;
        }

        .kv-val {
          font-weight: 600;
          text-align: right;
          word-break: break-word;
        }

        .low-conf {
          font-size: 11.5px;
          color: #C89B3C;
          display: flex;
          gap: 5px;
          margin-top: 10px;
          line-height: 1.5;
        }

        .warn-banner {
          display: flex;
          gap: 10px;
          padding: 13px 14px;
          border-radius: 12px;
          background: #FBE9E4;
          border: 1px solid #E3B6A9;
        }

        .warn-banner-title {
          font-weight: 700;
          font-size: 13px;
          color: #8C3A24;
          margin-bottom: 3px;
        }

        .warn-banner-body {
          font-size: 12.5px;
          color: #7A4C3C;
          line-height: 1.5;
        }

        .warn-banner-subtle {
          background: #FBF9F3;
          border-color: #E4DFCF;
          align-items: center;
        }

        .warn-banner-subtle .warn-banner-body {
          color: #5B5647;
        }

        .gate-check {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          font-size: 12.5px;
          color: #3C3A32;
          line-height: 1.4;
          margin-bottom: 12px;
          cursor: pointer;
        }

        .gate-check input {
          margin-top: 2px;
          accent-color: #2F6F5E;
          width: 15px;
          height: 15px;
          flex-shrink: 0;
        }

        .chat-list {
          flex: 1;
          overflow-y: auto;
          padding: 6px 16px 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .chat-row {
          display: flex;
        }

        .chat-row-user {
          justify-content: flex-end;
        }

        .chat-bubble {
          max-width: 82%;
          background: #FBF9F3;
          border: 1px solid #E4DFCF;
          border-radius: 14px 14px 14px 4px;
          padding: 10px 13px;
          font-size: 13.5px;
          line-height: 1.5;
          color: #1E2A32;
        }

        .chat-bubble-user {
          background: #2F6F5E;
          border-color: #2F6F5E;
          color: #F5F2E8;
          border-radius: 14px 14px 4px 14px;
        }

        .chat-bubble-typing {
          display: flex;
          align-items: center;
          gap: 7px;
          color: #5B5647;
        }

        .chat-bubble-error {
          display: flex;
          align-items: center;
          gap: 7px;
          background: #FBE9E4;
          border-color: #E3B6A9;
          color: #8C3A24;
        }

        .chat-letter-badge {
          display: flex;
          align-items: center;
          gap: 4px;
          font-size: 10.5px;
          font-weight: 700;
          color: #2F6F5E;
          margin-top: 6px;
        }

        .chat-input-row {
          display: flex;
          align-items: flex-end;
          gap: 8px;
          padding: 10px 14px 16px;
          border-top: 1px solid #DED8C8;
          background: #EFEBE1;
          flex-shrink: 0;
        }

        .chat-input {
          flex: 1;
          resize: none;
          max-height: 90px;
          padding: 10px 13px;
          border-radius: 14px;
          border: 1px solid #C6C0B2;
          background: #FBF9F3;
          font-size: 13.5px;
          font-family: inherit;
          color: #1E2A32;
          line-height: 1.4;
        }

        .chat-input:focus {
          outline: 2px solid #2F6F5E;
          outline-offset: 1px;
        }

        .chat-send {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          border: none;
          background: #2F6F5E;
          color: #F5F2E8;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
        }

        .chat-send:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }

        .defect-list {
          margin: 0;
          padding-left: 18px;
          font-size: 13px;
          line-height: 1.6;
        }

        .ce-block {
          margin-top: 14px;
          padding-top: 12px;
          border-top: 1px dashed #DED8C8;
        }

        .ce-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .ce-title {
          font-size: 12px;
          font-weight: 700;
          color: #3C3A32;
        }

        .ce-value {
          font-family: 'Source Serif 4', serif;
          font-size: 16px;
          font-weight: 700;
        }

        .ce-track {
          height: 6px;
          border-radius: 4px;
          background: #E4DFCF;
          margin-top: 8px;
          overflow: hidden;
        }

        .ce-fill {
          height: 100%;
          border-radius: 4px;
          transition: width .25s;
        }

        .ce-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-top: 8px;
        }

        .ce-foot span:first-child {
          font-size: 11px;
          color: #8A8377;
          font-family: 'Source Serif 4', serif;
        }

        .ce-weights {
          font-size: 11px;
          color: #8A8377;
          margin-top: 6px;
        }

        .guidance-list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .guidance-list li {
          display: flex;
          gap: 8px;
          font-size: 13.5px;
          line-height: 1.5;
          align-items: flex-start;
        }

        .guidance-list svg {
          flex-shrink: 0;
          margin-top: 2px;
        }

        .steps-list {
          margin: 0;
          padding-left: 18px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          font-size: 13.5px;
          line-height: 1.5;
        }

        .letter-card {
          background: #FBF9F3;
          border: 1px solid #E4DFCF;
          border-radius: 13px;
          padding: 16px;
        }

        .detail-title {
          font-family: 'Source Serif 4', serif;
          font-size: 21px;
          font-weight: 600;
          margin-top: 10px;
        }

        .detail-date {
          font-size: 12px;
          color: #8A8377;
          margin-top: 2px;
          margin-bottom: 4px;
        }

        .thumb-row {
          display: flex;
          gap: 10px;
          padding-top: 14px;
        }

        .thumb {
          position: relative;
          width: 74px;
          height: 74px;
          border-radius: 11px;
          overflow: hidden;
          cursor: pointer;
          border: 1px solid #E4DFCF;
        }

        .thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }

        .thumb-label {
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          background: rgba(30,42,50,0.72);
          color: #EFEBE1;
          font-size: 9.5px;
          font-weight: 600;
          padding: 3px 5px;
          display: flex;
          align-items: center;
          gap: 3px;
        }

        .img-overlay {
          position: absolute;
          inset: 0;
          background: rgba(20,26,30,0.92);
          z-index: 50;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 30px;
        }

        .img-overlay img {
          max-width: 100%;
          max-height: 100%;
          border-radius: 10px;
        }

        .overlay-close {
          position: absolute;
          top: 14px;
          right: 14px;
          background: rgba(255,255,255,0.12);
        }

        .segmented {
          display: flex;
          gap: 6px;
          border: 1px solid #E4DFCF;
          border-radius: 11px;
          padding: 4px;
          background: #FBF9F3;
        }

        .seg-btn {
          flex: 1;
          padding: 8px 6px;
          border-radius: 8px;
          border: 1px solid transparent;
          background: transparent;
          font-size: 12px;
          font-weight: 600;
          color: #5B5647;
          cursor: pointer;
        }

        .seg-btn.active {
          color: #F5F2E8;
        }

        .weight-row {
          margin-bottom: 14px;
        }

        .weight-label {
          display: flex;
          justify-content: space-between;
          gap: 10px;
          font-size: 12.5px;
          margin-bottom: 6px;
          color: #3C3A32;
          font-weight: 600;
        }

        .slider {
          width: 100%;
          accent-color: #2F6F5E;
        }

        .bottom-nav {
          display: flex;
          border-top: 1px solid #DED8C8;
          background: #EFEBE1;
          flex-shrink: 0;
        }

        .nav-item {
          flex: 1;
          padding: 10px 0 16px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 3px;
          font-size: 10.5px;
          font-weight: 600;
          color: #8A8377;
          background: none;
          border: none;
          cursor: pointer;
        }

        .nav-item.active {
          color: #2F6F5E;
        }

        ::-webkit-scrollbar {
          width: 0;
          height: 0;
        }

        @media (max-width: 500px) {
          .app-outer {
            padding: 0;
          }

          .phone {
            width: 100vw;
            height: 100vh;
            max-height: none;
            border-radius: 0;
            border: none;
          }
        }
      `}</style>

      <div className="phone">
        {body}

        <ImageOverlay
          src={overlayImg}
          onClose={() =>
            setOverlayImg(null)
          }
        />

        {showBottomNav && (
          <div className="bottom-nav">
            <button
              className={
                "nav-item" +
                (screen ===
                "dashboard"
                  ? " active"
                  : "")
              }
              onClick={() => {
                setActiveComplaint(
                  null
                );

                setScreen(
                  "dashboard"
                );
              }}
            >
              <Home size={19} />
              Home
            </button>

            <button
              className={
                "nav-item" +
                (screen ===
                "reminders"
                  ? " active"
                  : "")
              }
              onClick={() =>
                setScreen(
                  "reminders"
                )
              }
            >
              <Bell size={19} />
              Reminders
            </button>

            <button
              className="nav-item"
              onClick={() => {
                resetFlow();

                setScreen(
                  "describe"
                );
              }}
            >
              <Plus size={19} />
              New
            </button>

            <button
              className={
                "nav-item" +
                (screen ===
                "settings"
                  ? " active"
                  : "")
              }
              onClick={() =>
                setScreen(
                  "settings"
                )
              }
            >
              <SettingsIcon
                size={19}
              />
              Settings
            </button>
          </div>
        )}
      </div>
    </div>
  );
}