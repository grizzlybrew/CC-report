/* ==================================
   1. KONFIGURASI & STATE
================================== */

const STORAGE_DB = "caseConferenceDatabase";
const STORAGE_STORE = "reports";
const STORAGE_ID = "currentReport";

const LOGO_PRIMARY_URL = "https://grizzlybrew.github.io/laporan-hasil-CC/logo-kemensos.png";
const LOGO_FALLBACK_URL = "./logo%20kemensos.svg";

const REQUIRED_FIELDS = [
  "name", "birth", "address", "case", "referral", "entry",
  "assessment", "intervention", "recommendation",
  "meetingDate", "officer"
];

let db = null;
let signatureData = "";
let photoData = [];
let saveTimer = null;
let cachedLogoDataUrl = null;
let currentMobileTab = "form";
let currentStep = 1;

const dom = {};

function cacheDOM() {
  const ids = [
    "name", "birth", "address", "case", "referral", "entry",
    "assessment", "intervention", "recommendation",
    "city", "meetingDate", "officer",
    "signatureInput", "signatureCanvas", "sigDrawBox", "sigUploadBox", "sigActiveBanner",
    "photoInput", "photoCount", "photoThumbList", "clearAllPhotosBtn",
    "saveIndicator", "saveStatusText", "pageSummary", "zoomIndicator",
    "previewArea", "previewScaleHost", "reportPages", "photoPages",
    "mainContainer", "mobilePageBadge", "mobileProgressBadge", "mobileSwitchActionBtn",
    "progressPercent", "progressFill", "toastContainer"
  ];

  ids.forEach(id => {
    dom[id] = document.getElementById(id);
  });
  dom.exportBtns = document.querySelectorAll(".export-trigger");
}

/* ==================================
   2. TOAST NOTIFICATION & STEPPER UX
================================== */

function showToast(message, type = "info") {
  if (!dom.toastContainer) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(8px)";
    toast.style.transition = "all 0.2s ease";
    setTimeout(() => toast.remove(), 220);
  }, 2800);
}

function goToStep(stepNumber) {
  currentStep = Math.min(4, Math.max(1, stepNumber));

  document.querySelectorAll(".step-card").forEach(card => {
    card.classList.toggle("active", Number(card.dataset.stepCard) === currentStep);
  });

  document.querySelectorAll(".step-pill").forEach(pill => {
    pill.classList.toggle("active", Number(pill.dataset.step) === currentStep);
  });

  if (currentStep === 3) {
    resizeSignatureCanvas();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateProgressUI() {
  let filledCount = 0;
  REQUIRED_FIELDS.forEach(id => {
    if (dom[id] && (dom[id].value || "").trim().length > 0) {
      filledCount++;
    }
  });

  const percent = Math.round((filledCount / REQUIRED_FIELDS.length) * 100);
  if (dom.progressPercent) dom.progressPercent.textContent = `${percent}%`;
  if (dom.progressFill) dom.progressFill.style.width = `${percent}%`;
  if (dom.mobileProgressBadge) dom.mobileProgressBadge.textContent = `${percent}%`;

  // Tandai step yang sudah lengkap
  const stepChecks = {
    1: ["name", "birth", "address", "case", "referral", "entry"],
    2: ["assessment", "intervention", "recommendation"],
    3: ["meetingDate", "officer"],
    4: []
  };

  Object.entries(stepChecks).forEach(([step, fields]) => {
    const pill = document.querySelector(`.step-pill[data-step="${step}"]`);
    if (!pill) return;
    if (Number(step) === 4) {
      pill.classList.toggle("completed", photoData.length > 0);
    } else {
      const allDone = fields.every(f => dom[f] && (dom[f].value || "").trim().length > 0);
      pill.classList.toggle("completed", allDone);
    }
  });

  // Update penghitung karakter textarea
  ["assessment", "intervention", "recommendation"].forEach(id => {
    const counter = document.getElementById(`count-${id}`);
    if (counter && dom[id]) {
      counter.textContent = `${dom[id].value.length} karakter`;
    }
  });
}

/* ==================================
   3. NAVIGASI & PENSKALAAN LAYAR HP
================================== */

function switchMobileTab(tabName) {
  currentMobileTab = tabName === "preview" ? "preview" : "form";

  if (dom.mainContainer) {
    dom.mainContainer.classList.remove("tab-form-active", "tab-preview-active");
    dom.mainContainer.classList.add(
      currentMobileTab === "preview" ? "tab-preview-active" : "tab-form-active"
    );
  }

  document.querySelectorAll(".mobile-tab").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === currentMobileTab);
  });

  if (dom.mobileSwitchActionBtn) {
    dom.mobileSwitchActionBtn.textContent =
      currentMobileTab === "preview" ? "← Edit Formulir" : "Lihat Pratinjau A4";
  }

  window.scrollTo({ top: 0, behavior: "smooth" });

  if (currentMobileTab === "preview") {
    requestAnimationFrame(() => scalePreviewForMobile());
  }
}

function toggleMobileTab() {
  switchMobileTab(currentMobileTab === "form" ? "preview" : "form");
}

function scalePreviewForMobile() {
  const host = dom.previewScaleHost;
  const area = dom.previewArea;
  if (!host || !area) return;

  host.style.transform = "none";
  area.style.height = "auto";

  const areaStyles = getComputedStyle(area);
  const padLeft = parseFloat(areaStyles.paddingLeft) || 0;
  const padRight = parseFloat(areaStyles.paddingRight) || 0;
  const availableWidth = area.clientWidth - padLeft - padRight;
  const a4WidthPx = host.offsetWidth;

  if (availableWidth > 0 && a4WidthPx > availableWidth) {
    const scale = availableWidth / a4WidthPx;
    host.style.transform = `scale(${scale})`;
    const scaledHeight = Math.ceil(host.scrollHeight * scale);
    area.style.height = `${scaledHeight + padLeft + padRight}px`;
    if (dom.zoomIndicator) dom.zoomIndicator.textContent = `${Math.round(scale * 100)}%`;
  } else {
    if (dom.zoomIndicator) dom.zoomIndicator.textContent = "100%";
  }
}

/* ==================================
   4. FORMAT TANGGAL & DATA LOGO
================================== */

function formatDate(value) {
  if (!value) return "";
  const parts = value.split("-");
  if (parts.length !== 3) return value;

  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(date.getTime())) return value;

  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function loadLogoAsDataURL(url) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 200;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      } catch (e) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function ensureSafeLogo() {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  cachedLogoDataUrl = await loadLogoAsDataURL(LOGO_PRIMARY_URL);
  if (!cachedLogoDataUrl) {
    cachedLogoDataUrl = await loadLogoAsDataURL(LOGO_FALLBACK_URL);
  }
  return cachedLogoDataUrl;
}

/* ==================================
   5. MESIN PAGINASI A4 REAL-TIME
================================== */

function createA4Page(container) {
  const page = document.createElement("div");
  page.className = "page";

  const content = document.createElement("div");
  content.className = "page-content";

  page.appendChild(content);
  container.appendChild(page);
  return content;
}

function isOverflowing(pageContent) {
  return pageContent.scrollHeight > pageContent.clientHeight + 1;
}

function buildParagraphElements(text) {
  const normalized = (text || "").trim();
  if (!normalized) return [];

  const rawParagraphs = normalized.split(/\n+/);
  return rawParagraphs.map(pText => {
    const p = document.createElement("p");
    p.className = "doc-paragraph";
    p.textContent = pText.trim();
    return p;
  });
}

function splitParagraphToFit(paragraphEl, valueContainer, pageContent) {
  const fullText = paragraphEl.textContent;
  const words = fullText.split(/\s+/);

  if (words.length <= 1) return null;

  let low = 1;
  let high = words.length - 1;
  let bestFit = 0;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    paragraphEl.textContent = words.slice(0, mid).join(" ");

    if (!isOverflowing(pageContent)) {
      bestFit = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (bestFit === 0) {
    paragraphEl.textContent = fullText;
    return null;
  }

  paragraphEl.textContent = words.slice(0, bestFit).join(" ");
  const remainingText = words.slice(bestFit).join(" ");

  const nextP = document.createElement("p");
  nextP.className = "doc-paragraph";
  nextP.textContent = remainingText;
  return nextP;
}

function appendFlowRow(container, currentPageContent, rowConfig) {
  let activeContent = currentPageContent;

  const createRowShell = (showHeader) => {
    const row = document.createElement("div");
    row.className = rowConfig.isIdentity ? "document-row" : "document-row section-row";
    if (rowConfig.noTopMargin) row.style.marginTop = "0";

    const colNum = document.createElement("div");
    colNum.textContent = showHeader ? rowConfig.num : "";

    const colLabel = document.createElement("div");
    colLabel.textContent = showHeader ? rowConfig.label : "";

    const colColon = document.createElement("div");
    colColon.textContent = showHeader ? ":" : "";

    const colVal = document.createElement("div");
    colVal.className = "value";

    row.append(colNum, colLabel, colColon, colVal);
    return { row, colVal };
  };

  const paragraphs = buildParagraphElements(rowConfig.value);

  if (paragraphs.length === 0) {
    const { row } = createRowShell(true);
    activeContent.appendChild(row);
    if (isOverflowing(activeContent)) {
      activeContent.removeChild(row);
      activeContent = createA4Page(container);
      activeContent.appendChild(row);
    }
    return activeContent;
  }

  let isFirstChunkOfRow = true;
  let shell = createRowShell(true);
  activeContent.appendChild(shell.row);

  if (isOverflowing(activeContent)) {
    activeContent.removeChild(shell.row);
    activeContent = createA4Page(container);
    activeContent.appendChild(shell.row);
  }

  let queue = [...paragraphs];

  while (queue.length > 0) {
    const p = queue.shift();
    shell.colVal.appendChild(p);

    if (isOverflowing(activeContent)) {
      const overflowParagraph = splitParagraphToFit(p, shell.colVal, activeContent);

      if (overflowParagraph) {
        activeContent = createA4Page(container);
        shell = createRowShell(false);
        shell.row.style.marginTop = "0";
        activeContent.appendChild(shell.row);
        queue.unshift(overflowParagraph);
      } else {
        shell.colVal.removeChild(p);

        if (isFirstChunkOfRow && shell.colVal.childNodes.length === 0) {
          activeContent.removeChild(shell.row);
          activeContent = createA4Page(container);
          shell = createRowShell(true);
          activeContent.appendChild(shell.row);
        } else {
          activeContent = createA4Page(container);
          shell = createRowShell(false);
          shell.row.style.marginTop = "0";
          activeContent.appendChild(shell.row);
        }
        queue.unshift(p);
      }
    }

    isFirstChunkOfRow = false;
  }

  return activeContent;
}

function renderReportPages() {
  const container = dom.reportPages;
  container.innerHTML = "";

  if (dom.previewScaleHost) {
    dom.previewScaleHost.style.transform = "none";
  }

  let activeContent = createA4Page(container);

  // 1. Logo Kemensos
  const logoArea = document.createElement("div");
  logoArea.className = "logo-area";
  const logoImg = document.createElement("img");
  logoImg.id = "kemensosLogo";
  logoImg.alt = "Logo Kementerian Sosial Republik Indonesia";
  logoImg.src = cachedLogoDataUrl || LOGO_PRIMARY_URL;
  logoImg.onerror = function() {
    this.onerror = null;
    this.src = LOGO_FALLBACK_URL;
  };
  logoArea.appendChild(logoImg);
  activeContent.appendChild(logoArea);

  // 2. Judul Dokumen
  const titleEl = document.createElement("div");
  titleEl.className = "document-title";
  titleEl.textContent = "LAPORAN HASIL CASE CONFERENCE";
  activeContent.appendChild(titleEl);

  // 3. Header Poin 1
  const row1Header = document.createElement("div");
  row1Header.className = "document-row";
  row1Header.innerHTML = `
    <div>1.</div>
    <div>Pembahasan Kasus PM atas nama</div>
    <div></div>
    <div></div>
  `;
  activeContent.appendChild(row1Header);

  // 4. Sub-poin Identitas (a - f)
  const identityWrap = document.createElement("div");
  identityWrap.className = "identity";
  activeContent.appendChild(identityWrap);

  const identityItems = [
    { num: "a.", label: "Nama", value: dom.name.value },
    { num: "b.", label: "Tempat, Tanggal Lahir", value: dom.birth.value },
    { num: "c.", label: "Alamat", value: dom.address.value },
    { num: "d.", label: "Kasus", value: dom.case.value },
    { num: "e.", label: "Rujukan", value: dom.referral.value },
    { num: "f.", label: "Tanggal Masuk", value: formatDate(dom.entry.value) }
  ];

  identityItems.forEach(item => {
    const row = document.createElement("div");
    row.className = "document-row";
    row.innerHTML = `
      <div>${item.num}</div>
      <div>${item.label}</div>
      <div>:</div>
      <div class="value"></div>
    `;
    row.querySelector(".value").textContent = (item.value || "").trim();
    identityWrap.appendChild(row);
  });

  // 5. Poin Utama 2, 3, 4
  const mainSections = [
    { num: "2.", label: "Pembahasan Hasil Asesmen", value: dom.assessment.value },
    { num: "3.", label: "Rencana Intervensi", value: dom.intervention.value },
    { num: "4.", label: "Rekomendasi Hasil Kesepakatan", value: dom.recommendation.value }
  ];

  mainSections.forEach(sec => {
    activeContent = appendFlowRow(container, activeContent, sec);
  });

  // 6. Blok Tanda Tangan (Anti-Orphan)
  const sigBlock = document.createElement("div");
  sigBlock.className = "signature";
  sigBlock.style.marginTop = "10mm";

  const cityText = (dom.city.value || "").trim() || "Jakarta";
  const meetingText = formatDate(dom.meetingDate.value);
  const officerText = (dom.officer.value || "").trim();

  sigBlock.innerHTML = `
    <div class="signature-date">${cityText}, ${meetingText}</div>
    <div>Petugas Pelaksana,</div>
    <div class="signature-space" style="height:${signatureData ? "4mm" : "18mm"}"></div>
    ${signatureData ? `<img src="${signatureData}" alt="Tanda Tangan Petugas">` : ""}
    <div><b></b></div>
  `;
  sigBlock.querySelector("b").textContent = officerText;

  activeContent.appendChild(sigBlock);

  if (isOverflowing(activeContent)) {
    activeContent.removeChild(sigBlock);

    const lastRow = activeContent.lastElementChild;
    let companionRow = null;

    if (lastRow && lastRow.classList.contains("document-row")) {
      const valContainer = lastRow.querySelector(".value");
      const paragraphs = valContainer ? Array.from(valContainer.querySelectorAll(".doc-paragraph")) : [];

      if (paragraphs.length > 1) {
        const lastParagraph = paragraphs[paragraphs.length - 1];
        valContainer.removeChild(lastParagraph);

        companionRow = document.createElement("div");
        companionRow.className = "document-row section-row";
        companionRow.style.marginTop = "0";
        companionRow.innerHTML = `<div></div><div></div><div></div><div class="value"></div>`;
        companionRow.querySelector(".value").appendChild(lastParagraph);
      } else if (paragraphs.length === 1) {
        const p = paragraphs[0];
        const words = p.textContent.trim().split(/\s+/);
        if (words.length > 25) {
          const splitIndex = words.length - 18;
          p.textContent = words.slice(0, splitIndex).join(" ");

          const tailP = document.createElement("p");
          tailP.className = "doc-paragraph";
          tailP.textContent = words.slice(splitIndex).join(" ");

          companionRow = document.createElement("div");
          companionRow.className = "document-row section-row";
          companionRow.style.marginTop = "0";
          companionRow.innerHTML = `<div></div><div></div><div></div><div class="value"></div>`;
          companionRow.querySelector(".value").appendChild(tailP);
        } else {
          activeContent.removeChild(lastRow);
          companionRow = lastRow;
        }
      }
    }

    activeContent = createA4Page(container);
    if (companionRow) {
      activeContent.appendChild(companionRow);
    }
    sigBlock.style.marginTop = "10mm";
    activeContent.appendChild(sigBlock);
  }

  updatePageCounter();
  updateProgressUI();
  scalePreviewForMobile();
}

function updatePageCounter() {
  const reportCount = dom.reportPages.querySelectorAll(".page").length;
  const docCount = photoData.length > 0 ? Math.ceil(photoData.length / 2) : 1;
  const totalPages = reportCount + (photoData.length > 0 ? docCount : 0);

  if (dom.pageSummary) {
    dom.pageSummary.textContent = `Format A4 • ${reportCount} Halaman Laporan + ${docCount} Halaman Dokumentasi`;
  }
  if (dom.mobilePageBadge) {
    dom.mobilePageBadge.textContent = `${totalPages} Hal`;
  }
}

/* ==================================
   6. DIGITAL SIGNATURE PAD & UPLOAD
================================== */

let isDrawing = false;
let hasCanvasStrokes = false;

function switchSigMode(mode) {
  document.querySelectorAll(".sig-mode-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.sigMode === mode);
  });

  if (dom.sigDrawBox) dom.sigDrawBox.style.display = mode === "draw" ? "block" : "none";
  if (dom.sigUploadBox) dom.sigUploadBox.style.display = mode === "upload" ? "block" : "none";

  if (mode === "draw") {
    resizeSignatureCanvas();
  }
}

function resizeSignatureCanvas() {
  const canvas = dom.signatureCanvas;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = "#111b2e";
  hasCanvasStrokes = false;
}

function initSignaturePad() {
  const canvas = dom.signatureCanvas;
  if (!canvas) return;

  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const startDraw = (e) => {
    isDrawing = true;
    hasCanvasStrokes = true;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const ctx = canvas.getContext("2d");
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!isDrawing) return;
    isDrawing = false;
    if (hasCanvasStrokes) {
      signatureData = canvas.toDataURL("image/png");
      updateSignatureBanner();
      renderReportPages();
      saveForm();
    }
  };

  canvas.addEventListener("mousedown", startDraw);
  canvas.addEventListener("mousemove", draw);
  window.addEventListener("mouseup", endDraw);

  canvas.addEventListener("touchstart", startDraw, { passive: false });
  canvas.addEventListener("touchmove", draw, { passive: false });
  window.addEventListener("touchend", endDraw);
}

function clearSignatureCanvas() {
  resizeSignatureCanvas();
  removeSignature();
}

function updateSignatureBanner() {
  if (dom.sigActiveBanner) {
    dom.sigActiveBanner.style.display = signatureData ? "flex" : "none";
  }
}

function removeSignature() {
  signatureData = "";
  if (dom.signatureInput) dom.signatureInput.value = "";
  updateSignatureBanner();
  renderReportPages();
  saveForm();
}

/* ==================================
   7. MANAJEMEN & PREVIEW DOKUMENTASI
================================== */

function movePhoto(index, direction) {
  const target = index + direction;
  if (target < 0 || target >= photoData.length) return;
  const temp = photoData[index];
  photoData[index] = photoData[target];
  photoData[target] = temp;
  renderPhotos();
  saveForm();
}

function removePhoto(index) {
  photoData.splice(index, 1);
  renderPhotos();
  saveForm();
  showToast("Foto dihapus.");
}

function clearAllPhotos() {
  if (!confirm("Hapus semua foto dokumentasi?")) return;
  photoData = [];
  renderPhotos();
  saveForm();
  showToast("Semua foto dokumentasi dihapus.");
}

function renderPhotoThumbnails() {
  dom.photoThumbList.innerHTML = "";
  dom.photoCount.textContent = photoData.length
    ? `${photoData.length} foto terpasang (${Math.ceil(photoData.length / 2)} halaman)`
    : "Belum ada foto yang diunggah.";

  if (dom.clearAllPhotosBtn) {
    dom.clearAllPhotosBtn.style.display = photoData.length > 0 ? "inline-block" : "none";
  }

  photoData.forEach((src, index) => {
    const card = document.createElement("div");
    card.className = "thumb-card";

    const badge = document.createElement("span");
    badge.className = "thumb-badge";
    badge.textContent = `#${index + 1}`;

    const img = document.createElement("img");
    img.src = src;
    img.alt = `Foto ${index + 1}`;

    const actions = document.createElement("div");
    actions.className = "thumb-actions";

    if (index > 0) {
      const leftBtn = document.createElement("button");
      leftBtn.type = "button";
      leftBtn.className = "thumb-btn";
      leftBtn.title = "Geser maju";
      leftBtn.textContent = "←";
      leftBtn.onclick = () => movePhoto(index, -1);
      actions.appendChild(leftBtn);
    }

    if (index < photoData.length - 1) {
      const rightBtn = document.createElement("button");
      rightBtn.type = "button";
      rightBtn.className = "thumb-btn";
      rightBtn.title = "Geser mundur";
      rightBtn.textContent = "→";
      rightBtn.onclick = () => movePhoto(index, 1);
      actions.appendChild(rightBtn);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "thumb-btn del";
    delBtn.title = "Hapus foto";
    delBtn.textContent = "×";
    delBtn.onclick = () => removePhoto(index);
    actions.appendChild(delBtn);

    card.append(badge, img, actions);
    dom.photoThumbList.appendChild(card);
  });
}

function renderPhotos() {
  renderPhotoThumbnails();
  dom.photoPages.innerHTML = "";

  if (!photoData.length) {
    dom.photoPages.innerHTML = `
      <div class="page">
        <div class="page-content">
          <div class="page-two-title">DOKUMENTASI</div>
          <div class="photo-grid">
            <p style="color:#999;text-align:center">
              Dokumentasi akan muncul setelah foto diunggah.
            </p>
          </div>
        </div>
      </div>
    `;
    updatePageCounter();
    updateProgressUI();
    scalePreviewForMobile();
    return;
  }

  for (let i = 0; i < photoData.length; i += 2) {
    const page = document.createElement("div");
    page.className = "page";

    const content = document.createElement("div");
    content.className = "page-content";

    const title = document.createElement("div");
    title.className = "page-two-title";
    title.textContent = "DOKUMENTASI";
    content.appendChild(title);

    const grid = document.createElement("div");
    grid.className = "photo-grid";

    photoData.slice(i, i + 2).forEach((photo, idx) => {
      const item = document.createElement("div");
      item.className = "photo-item";

      const img = document.createElement("img");
      img.alt = `Dokumentasi Case Conference ${i + idx + 1}`;
      img.src = photo;

      item.appendChild(img);
      grid.appendChild(item);
    });

    content.appendChild(grid);
    page.appendChild(content);
    dom.photoPages.appendChild(page);
  }

  updatePageCounter();
  updateProgressUI();
  scalePreviewForMobile();
}

function updateAllPreviews() {
  updateSignatureBanner();
  renderReportPages();
  renderPhotos();
}

/* ==================================
   8. PENYIMPANAN OTOMATIS (INDEXEDDB)
================================== */

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB tidak didukung."));
      return;
    }

    const request = indexedDB.open(STORAGE_DB, 1);

    request.onupgradeneeded = (event) => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains(STORAGE_STORE)) {
        database.createObjectStore(STORAGE_STORE, { keyPath: "id" });
      }
    };

    request.onsuccess = (event) => {
      db = event.target.result;
      resolve(db);
    };

    request.onerror = () => reject(request.error);
  });
}

function saveToDatabase(data) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("Database belum siap."));
    const tx = db.transaction(STORAGE_STORE, "readwrite");
    tx.objectStore(STORAGE_STORE).put({ id: STORAGE_ID, data });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function readFromDatabase() {
  return new Promise((resolve, reject) => {
    if (!db) return resolve(null);
    const tx = db.transaction(STORAGE_STORE, "readonly");
    const req = tx.objectStore(STORAGE_STORE).get(STORAGE_ID);
    req.onsuccess = () => resolve(req.result ? req.result.data : null);
    req.onerror = () => reject(req.error);
  });
}

function deleteFromDatabase() {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction(STORAGE_STORE, "readwrite");
    tx.objectStore(STORAGE_STORE).delete(STORAGE_ID);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function collectFormData() {
  const data = {};
  document.querySelectorAll(".editor-panel input:not([type=file]), .editor-panel textarea")
    .forEach(el => {
      data[el.id] = el.value;
    });
  data.signature = signatureData;
  data.photos = photoData;
  return data;
}

function setSaveBadge(saving, label) {
  if (!dom.saveIndicator || !dom.saveStatusText) return;
  dom.saveIndicator.classList.toggle("saving", saving);
  dom.saveStatusText.textContent = label;
}

function saveForm() {
  clearTimeout(saveTimer);
  setSaveBadge(true, "Menyimpan...");

  saveTimer = setTimeout(async () => {
    if (!db) {
      setSaveBadge(false, "Mode Offline");
      return;
    }

    try {
      await saveToDatabase(collectFormData());
      setSaveBadge(false, "Tersimpan Otomatis");
    } catch (error) {
      console.error(error);
      setSaveBadge(false, "Gagal Menyimpan");
    }
  }, 350);
}

async function loadForm() {
  try {
    const data = await readFromDatabase();

    if (data) {
      document.querySelectorAll(".editor-panel input:not([type=file]), .editor-panel textarea")
        .forEach(el => {
          if (Object.prototype.hasOwnProperty.call(data, el.id)) {
            el.value = data[el.id];
          }
        });

      signatureData = data.signature || "";
      photoData = Array.isArray(data.photos) ? data.photos : [];
      updateAllPreviews();
      setSaveBadge(false, "Draf Dipulihkan");
    } else {
      // Set default tanggal CC ke hari ini jika masih kosong
      if (dom.meetingDate && !dom.meetingDate.value) {
        dom.meetingDate.value = new Date().toISOString().slice(0, 10);
      }
      updateAllPreviews();
      setSaveBadge(false, "Siap Digunakan");
    }
  } catch (error) {
    console.error(error);
    updateAllPreviews();
  }
}

/* ==================================
   9. KOMPRESI GAMBAR & SAMPLE DATA
================================== */

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function compressPhoto(file) {
  const originalData = await fileToDataURL(file);

  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = function() {
      const maxDimension = 1400;
      let width = image.width;
      let height = image.height;

      if (width > maxDimension || height > maxDimension) {
        const ratio = Math.min(maxDimension / width, maxDimension / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image, 0, 0, width, height);

      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    image.onerror = reject;
    image.src = originalData;
  });
}

function fillSampleData() {
  dom.name.value = "Rizky Pratama";
  dom.birth.value = "Jakarta, 14 Agustus 2008";
  dom.address.value = "Jl. Bambu Apus Raya No. 24, RT 004/RW 003, Kec. Cipayung, Jakarta Timur";
  dom.case.value = "Anak Berhadapan dengan Hukum (ABH)";
  dom.referral.value = "Balai Pemasyarakatan (Bapas) Kelas I Jakarta Timur-Utara";
  dom.entry.value = "2026-11-10";
  dom.assessment.value =
    "Berdasarkan hasil asesmen biopsikososial, PM menunjukkan perkembangan adaptasi yang baik selama berada di Sentra Handayani Jakarta. PM memiliki motivasi tinggi untuk melanjutkan pendidikan kesetaraan dan memperbaiki komunikasi dengan keluarga inti.\n" +
    "Dukungan orang tua cukup kooperatif namun memerlukan penguatan pola pengasuhan positif serta pengawasan lingkungan pergaulan pasca-reintegrasi.";
  dom.intervention.value =
    "1. Pemberian layanan konseling psikososial individual dan terapi kelompok secara berkala.\n" +
    "2. Penguatan kapasitas keluarga melalui bimbingan sosial dan home visit bersama pekerja sosial daerah.\n" +
    "3. Fasilitasi asesmen minat bakat serta pelatihan keterampilan vokasional sesuai potensi PM.";
  dom.recommendation.value =
    "Forum Case Conference menyepakati bahwa PM layak mengikuti program rehabilitasi sosial lanjutan selama 3 bulan dengan evaluasi perkembangan setiap bulan, serta dipersiapkan untuk proses reintegrasi keluarga bersama Bapas dan Dinas Sosial setempat.";
  dom.city.value = "Jakarta";
  dom.meetingDate.value = new Date().toISOString().slice(0, 10);
  dom.officer.value = "Nadia Kusuma, S.Tr.Sos.";

  updateAllPreviews();
  saveForm();
  showToast("Contoh data berhasil diisi.", "success");
}

/* ==================================
   10. EKSPOR PDF A4 PRESISI
================================== */

function getPdfFilename() {
  const rawName = (dom.name.value || "").trim();
  const rawMeetingDate = (dom.meetingDate.value || "").trim();

  const safeName = rawName
    ? rawName.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ")
    : "Tanpa_Nama";

  let formattedDate = "Tanpa_Tanggal";
  if (rawMeetingDate) {
    const parts = rawMeetingDate.split("-");
    if (parts.length === 3) {
      formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    } else {
      formattedDate = rawMeetingDate.replace(/[\\/:*?"<>|]/g, "-");
    }
  }

  return `Laporan Hasil Case Conference_${safeName}_${formattedDate}.pdf`;
}

function setExportButtonsState(disabled, label) {
  dom.exportBtns.forEach(btn => {
    btn.disabled = disabled;
    const span = btn.querySelector("span");
    if (span) {
      span.textContent = label;
    } else {
      btn.textContent = label;
    }
  });
}

async function exportPDF() {
  const headerEl = document.querySelector(".app-header");
  const mobileTabsEl = document.querySelector(".mobile-tabs");
  const mobileBarEl = document.querySelector(".mobile-bottom-bar");
  const mainEl = document.querySelector(".workspace");
  const scrollY = window.scrollY;

  let exportStage = null;

  setExportButtonsState(true, "Membuat PDF...");

  try {
    if (typeof html2pdf === "undefined") {
      throw new Error("Library html2pdf belum termuat. Periksa koneksi internet Anda.");
    }

    clearTimeout(saveTimer);
    await ensureSafeLogo();
    updateAllPreviews();
    if (db) await saveToDatabase(collectFormData());

    const reportPageNodes = Array.from(dom.reportPages.querySelectorAll(".page"));
    const photoPageNodes = photoData.length > 0
      ? Array.from(dom.photoPages.querySelectorAll(".page"))
      : [];

    const allPages = [...reportPageNodes, ...photoPageNodes];
    if (!allPages.length) throw new Error("Halaman laporan tidak ditemukan.");

    headerEl.style.display = "none";
    if (mobileTabsEl) mobileTabsEl.style.display = "none";
    if (mobileBarEl) mobileBarEl.style.display = "none";
    mainEl.style.display = "none";
    window.scrollTo(0, 0);

    exportStage = document.createElement("div");
    exportStage.id = "pdf-export-stage";
    Object.assign(exportStage.style, {
      position: "static",
      width: "210mm",
      margin: "0",
      padding: "0",
      background: "#ffffff"
    });

    allPages.forEach((pageNode, index) => {
      const clonedPage = pageNode.cloneNode(true);
      Object.assign(clonedPage.style, {
        width: "210mm",
        height: "296.8mm",
        minHeight: "296.8mm",
        margin: "0",
        padding: "18mm 25mm 20mm",
        boxShadow: "none",
        background: "#ffffff",
        overflow: "hidden",
        pageBreakAfter: index < allPages.length - 1 ? "always" : "auto",
        breakAfter: index < allPages.length - 1 ? "page" : "auto"
      });

      const logo = clonedPage.querySelector("#kemensosLogo");
      if (logo) {
        if (cachedLogoDataUrl) {
          logo.removeAttribute("crossorigin");
          logo.src = cachedLogoDataUrl;
        } else {
          logo.style.display = "none";
        }
      }

      exportStage.appendChild(clonedPage);
    });

    document.body.appendChild(exportStage);

    const images = Array.from(exportStage.querySelectorAll("img"));
    await Promise.all(
      images.map(img => {
        if (!img.getAttribute("src") || img.style.display === "none") return Promise.resolve();
        if (typeof img.decode === "function") return img.decode().catch(() => {});
        return Promise.resolve();
      })
    );

    await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));

    const options = {
      margin: 0,
      filename: getPdfFilename(),
      image: { type: "jpeg", quality: 0.96 },
      html2canvas: {
        scale: 2,
        useCORS: false,
        allowTaint: false,
        backgroundColor: "#ffffff",
        scrollX: 0,
        scrollY: 0
      },
      jsPDF: {
        unit: "mm",
        format: "a4",
        orientation: "portrait",
        compress: true
      },
      pagebreak: {
        mode: ["css", "legacy"]
      }
    };

    await html2pdf().set(options).from(exportStage).save();
    showToast("PDF berhasil diunduh!", "success");

  } catch (error) {
    console.error("Gagal mengekspor PDF:", error);
    showToast("Gagal membuat PDF: " + (error?.message || "Kesalahan tidak diketahui"), "error");
  } finally {
    if (exportStage && exportStage.parentNode) {
      exportStage.parentNode.removeChild(exportStage);
    }
    headerEl.style.display = "";
    if (mobileTabsEl) mobileTabsEl.style.display = "";
    if (mobileBarEl) mobileBarEl.style.display = "";
    mainEl.style.display = "";
    scalePreviewForMobile();
    window.scrollTo(0, scrollY);
    setExportButtonsState(false, "Ekspor PDF");
  }
}

/* ==================================
   11. RESET FORMULIR
================================== */

async function resetForm() {
  if (!confirm("Yakin ingin menghapus seluruh isian, tanda tangan, dan foto dokumentasi?")) {
    return;
  }

  clearTimeout(saveTimer);

  document.querySelectorAll(".editor-panel input:not([type=file]), .editor-panel textarea")
    .forEach(el => {
      el.value = "";
    });

  dom.city.value = "Jakarta";
  dom.meetingDate.value = new Date().toISOString().slice(0, 10);
  if (dom.signatureInput) dom.signatureInput.value = "";
  if (dom.photoInput) dom.photoInput.value = "";

  signatureData = "";
  photoData = [];
  resizeSignatureCanvas();

  try {
    if (db) await deleteFromDatabase();
    updateAllPreviews();
    goToStep(1);
    setSaveBadge(false, "Formulir Direset");
    showToast("Formulir berhasil dikosongkan.");
  } catch (error) {
    console.error(error);
    showToast("Gagal menghapus data tersimpan.", "error");
  }
}

/* ==================================
   12. EVENT LISTENERS & INIT
================================== */

function bindEvents() {
  document.querySelectorAll(".editor-panel input:not([type=file]), .editor-panel textarea")
    .forEach(el => {
      el.addEventListener("input", () => {
        renderReportPages();
        saveForm();
      });
      el.addEventListener("change", () => {
        renderReportPages();
        saveForm();
      });
    });

  if (dom.signatureInput) {
    dom.signatureInput.addEventListener("change", async function() {
      const file = this.files[0];
      if (!file) return;

      if (!file.type.startsWith("image/")) {
        showToast("Silakan pilih file gambar.", "error");
        this.value = "";
        return;
      }

      try {
        signatureData = await fileToDataURL(file);
        updateSignatureBanner();
        renderReportPages();
        saveForm();
        showToast("Tanda tangan berhasil diunggah.", "success");
      } catch (error) {
        console.error(error);
        showToast("Tanda tangan gagal dibaca.", "error");
      }
    });
  }

  if (dom.photoInput) {
    dom.photoInput.addEventListener("change", async function() {
      const files = Array.from(this.files || []);
      const validFiles = files.filter(file => file.type.startsWith("image/"));
      if (!validFiles.length) return;

      try {
        dom.photoCount.textContent = `Memproses ${validFiles.length} foto...`;
        const newPhotos = [];
        for (const file of validFiles) {
          const compressed = await compressPhoto(file);
          newPhotos.push(compressed);
        }

        photoData = photoData.concat(newPhotos);
        renderPhotos();
        saveForm();
        this.value = "";
        showToast(`${newPhotos.length} foto ditambahkan.`, "success");
      } catch (error) {
        console.error(error);
        showToast("Sebagian foto gagal diproses.", "error");
      }
    });
  }

  window.addEventListener("resize", () => {
    scalePreviewForMobile();
  });
}

async function initialize() {
  cacheDOM();
  initSignaturePad();
  bindEvents();
  ensureSafeLogo().then(() => renderReportPages());

  try {
    await openDatabase();
    await loadForm();
  } catch (error) {
    console.error(error);
    updateAllPreviews();
  }
}

document.addEventListener("DOMContentLoaded", initialize);