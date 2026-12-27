(function () {
  if (window.__adingExtHooked) return;
  window.__adingExtHooked = true;

  window.__adingOrdersBySc = window.__adingOrdersBySc || {};
  window.__adingTeamsCache = window.__adingTeamsCache || [];
  window.__adingLastCopiedText = "";

  // Hook clipboard writes so programmatic click on "Salin" captures exact ADING text
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      const origWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = function (txt) {
        if (typeof txt === "string" && txt.trim().length > 10) {
          window.__adingLastCopiedText = txt.trim();
        }
        return origWriteText(txt).catch(() => {});
      };
    }
    const origExec = document.execCommand ? document.execCommand.bind(document) : null;
    if (origExec) {
      document.execCommand = function (cmd) {
        if (String(cmd).toLowerCase() === "copy") {
          const sel = window.getSelection ? String(window.getSelection()) : "";
          const act = document.activeElement;
          const val = act && (act.value || act.textContent) ? String(act.value || act.textContent) : "";
          const cap = sel.trim().length > 10 ? sel.trim() : (val.trim().length > 10 ? val.trim() : "");
          if (cap) window.__adingLastCopiedText = cap;
        }
        return origExec.apply(document, arguments);
      };
    }
  } catch (_) {}

  function preloadTeams(endpoint) {
    fetch(window.location.origin + endpoint + "?_t=" + Date.now())
      .then((r) => (r.ok ? r.json() : []))
      .then((arr) => {
        if (Array.isArray(arr) && arr.length > 0) {
          window.__adingTeamsCache = window.__adingTeamsCache.concat(arr);
        }
      })
      .catch(() => {});
  }
  preloadTeams("/api/provisioning/team-options");
  preloadTeams("/api/mapping-tim");

  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : (input && input.url ? input.url : "");
    const method = init && init.method ? init.method.toUpperCase() : "GET";
    const reqBody = init && typeof init.body === "string" ? init.body : null;
    const promise = origFetch.apply(this, arguments);

    promise
      .then((resp) => {
        try {
          if (url.includes("/api/provisioning/team-options") || url.includes("/api/mapping-tim")) {
            resp.clone().json().then((arr) => {
              if (Array.isArray(arr) && arr.length > 0) {
                window.__adingTeamsCache = window.__adingTeamsCache.concat(arr);
              }
            }).catch(() => {});
          } else if (
            url.includes("/api/provisioning/") &&
            !url.includes("/api/provisioning/dispatch-bulk") &&
            !url.includes("/api/provisioning/redispatch")
          ) {
            resp.clone().json().then((json) => {
              const rows = Array.isArray(json) ? json : (json && Array.isArray(json.data) ? json.data : []);
              rows.forEach((row) => {
                const scVal = row && (row.NO_SC || row.no_sc);
                if (scVal) window.__adingOrdersBySc[String(scVal)] = row;
              });
            }).catch(() => {});
          } else if (
            method === "POST" &&
            (url.includes("/api/provisioning/dispatch-bulk") || url.includes("/api/provisioning/redispatch"))
          ) {
            if (resp.ok && reqBody) {
              const bodyObj = JSON.parse(reqBody);
              const item = bodyObj.items && bodyObj.items[0] ? bodyObj.items[0] : bodyObj;
              const noSc = item.no_sc || bodyObj.no_sc || "";
              const timId = bodyObj.mapping_tim_id || "";
              const namaTim = bodyObj.nama_tim || bodyObj.nama_tim_baru || "";
              const sa = item.service_area || bodyObj.service_area_baru || "";
              const tgl = bodyObj.tanggal_dispatch || bodyObj.tanggal_dispatch_baru || "";
              const assignedBy = bodyObj.dispatched_by_name || "";
              const cachedOrder = window.__adingOrdersBySc[noSc] || {};

              let cachedTeam = null;
              for (const t of window.__adingTeamsCache) {
                if (String(t.id) === String(timId) || t.nama_tim === namaTim) {
                  cachedTeam = t;
                  break;
                }
              }

              const cleanLeader =
                cachedTeam && cachedTeam.leader_name
                  ? String(cachedTeam.leader_name)
                  : namaTim
                  ? namaTim.split("(")[0].trim()
                  : "";
              const cleanNik =
                cachedTeam && cachedTeam.leader_nik
                  ? String(cachedTeam.leader_nik)
                  : cachedTeam && cachedTeam.chief_code
                  ? String(cachedTeam.chief_code)
                  : "";

              let resolvedWonum = item.wonum || cachedOrder.WONUM || "";
              if ((!resolvedWonum || resolvedWonum === "-") && noSc) {
                const domNodes = document.querySelectorAll("tr, .card, div");
                for (const node of domNodes) {
                  const dTxt = node.innerText || "";
                  if (dTxt.includes(noSc) && dTxt.includes("WO") && dTxt.length < 1800) {
                    const wm = dTxt.match(/\b(WO[0-9]{6,})\b/i);
                    if (wm) {
                      resolvedWonum = wm[1].toUpperCase();
                      break;
                    }
                  }
                }
              }

              // Click "Salin" button on the order card/row to capture exact formatted text
              window.__adingLastCopiedText = "";
              try {
                let salinBtn = null;
                const cards = document.querySelectorAll("tr, .card, div");
                for (const card of cards) {
                  const cTxt = card.innerText || "";
                  if (noSc && cTxt.includes(noSc) && cTxt.length < 2500) {
                    const btns = card.querySelectorAll('button, a, [role="button"]');
                    for (const b of btns) {
                      const lbl = (b.innerText || b.textContent || "").trim().toLowerCase();
                      if (lbl === "salin" || lbl.includes("salin")) {
                        salinBtn = b;
                        break;
                      }
                    }
                    if (salinBtn) break;
                  }
                }
                if (salinBtn) salinBtn.click();
              } catch (_) {}

              function buildSalinFallback(ord, sc, wo) {
                if (!ord || typeof ord !== "object") return "";
                const g = (keys, def = "-") => {
                  for (const k of keys) {
                    const v = ord[k];
                    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
                  }
                  return def;
                };
                const desc = g(["DESCRIPTION", "description"], "-");
                let jenis = g(["JENIS_TRANSAKSI", "jenis_transaksi", "TYPE_ORDER"], "-");
                let pkt = g(["PAKET", "paket", "PRODUCT_NAME"], "-");
                const isOrbit =
                  /orbit/i.test(desc) || /orbit/i.test(jenis) || /orbit/i.test(pkt) || /^AOB/i.test(sc || "");
                if (isOrbit) {
                  if (jenis === "-") jenis = "ORBIT";
                  if (pkt === "-") pkt = "ORBIT";
                }
                const odpVal = g(["ODP", "odp", "NAMA_ODP"], isOrbit ? "KOSONG" : "-");
                const kordVal = g(["KORDINAT", "KOORDINAT", "koordinat", "kordinat"], "-");
                if (kordVal === "-" && pkt === "-" && jenis === "-" && desc === "-") return "";
                return [
                  "NO SC: " + (sc || g(["NO_SC", "no_sc"])),
                  "WONUM: " + (wo || g(["WONUM", "wonum"])),
                  "CREATED DATE: " + g(["CREATED_DATE", "created_date"]),
                  "BOOKING DATE: " + g(["BOOKING_DATE", "booking_date"]),
                  "DURASI: " + g(["DURASI", "durasi"]),
                  "STATUS ORDER: " + g(["STATUS_ORDER", "status_order"]),
                  "STATUS UTONLINE: " + g(["STATUS_UTONLINE", "status_utonline"]),
                  "STO: " + g(["STO", "sto"]),
                  "JENIS TRANSAKSI: " + jenis,
                  "PAKET: " + pkt,
                  "ONT: " + g(["ONT", "ont"]),
                  "DESCRIPTION: " + desc,
                  "NO INTERNET: " + g(["NO_INTERNET", "no_internet", "SERVICE_NUMBER"]),
                  "CUSTOMER NAME: " + g(["CUSTOMER_NAME", "customer_name", "NAMA_PELANGGAN"]),
                  "CONTACT NUMBER: " + g(["CONTACT_NUMBER", "contact_number", "NO_HP"]),
                  "ALAMAT: " + g(["ALAMAT", "alamat", "SERVICE_ADDRESS"]),
                  "ODP: " + odpVal,
                  "KORDINAT: " + kordVal,
                ].join("\n");
              }

              const payload = {
                no_sc: noSc,
                wonum: resolvedWonum === "-" ? "" : resolvedWonum,
                sto: item.sto || cachedOrder.STO || "",
                service_area: sa || (cachedTeam ? cachedTeam.service_area : ""),
                nama_tim: namaTim,
                leader_nik: cleanNik,
                leader_name: cleanLeader,
                paket: cachedOrder.PAKET || cachedOrder.paket || "",
                odp: cachedOrder.ODP || cachedOrder.odp || "",
                koordinat: cachedOrder.KORDINAT || cachedOrder.KOORDINAT || cachedOrder.koordinat || "",
                booking_date: cachedOrder.BOOKING_DATE || cachedOrder.booking_date || (tgl ? tgl + " 08:00:00" : ""),
                jenis_transaksi: cachedOrder.JENIS_TRANSAKSI || cachedOrder.jenis_transaksi || "",
                description: cachedOrder.DESCRIPTION || cachedOrder.description || "",
                created_date: cachedOrder.CREATED_DATE || cachedOrder.created_date || "",
                status_order: cachedOrder.STATUS_ORDER || cachedOrder.status_order || "",
                assigned_by: assignedBy,
                copied_text: "",
              };

              setTimeout(() => {
                payload.copied_text = window.__adingLastCopiedText || buildSalinFallback(cachedOrder, noSc, payload.wonum);
                if (noSc) {
                  window.postMessage({ source: "ADING_EXT_HOOK", type: "ADING_DISPATCH_TRIGGERED", payload }, "*");
                }
              }, 150);
            }
          }
        } catch (_) {}
      })
      .catch(() => {});

    return promise;
  };
})();
