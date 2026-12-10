// ============================================================
// ERA-PLANOGRAM — Google Apps Script
// ============================================================

const SHEET_NAME       = 'ERA-PLANOGRAM';
const INV_SHEET        = 'DEVICE_INVENTORY';
const LOG_SHEET        = 'DEVICE_LOG';
const FOTO_ROOT_FOLDER_ID = '1LG9I2fhm3YY6rNUpRUBOHjP6dCQ0FeXc';

// Tanggal mulai periode submit yang valid — data sebelum ini dianggap lama
// Ganti setiap awal periode kampanye baru (format: 'YYYY-MM-DD')
const SUBMIT_WINDOW_START = '2026-08-01';

// Foto LDU/Wallbay harus diambil maks sekian menit sebelum di-upload —
// dicek di sini juga (bukan cuma client) supaya tidak bisa dilewati via DevTools/API langsung.
// 2 jam — batas lama (30 menit) terlalu ketat: Store Leader yang memotret dulu lalu
// menyelesaikan checklist bisa gagal upload hanya karena telat beberapa menit.
// Harus sama dengan FOTO_MAX_AGE_MIN di assets/js/foto-upload.js.
const FOTO_MAX_AGE_MIN = 120;

// Jalankan fungsi ini SATU KALI di editor untuk grant izin Drive penuh
function testDriveAccess() {
  var root = DriveApp.getFolderById(FOTO_ROOT_FOLDER_ID);
  var test = root.createFolder('_TEST_DELETE_ME');
  test.setTrashed(true);
  Logger.log('Drive createFolder OK: ' + root.getName());
}

// ── Helper: buat sheet jika belum ada ──
function getOrCreateSheetWithHeaders(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  }
  return sheet;
}

function getInventorySheet(ss) {
  return getOrCreateSheetWithHeaders(ss, INV_SHEET, [
    'device_id','plant_code','store_name','brand','device_name','serial_no',
    'status','location','added_date','last_updated','notes'
  ]);
}

function getLogSheet(ss) {
  return getOrCreateSheetWithHeaders(ss, LOG_SHEET, [
    'timestamp','device_id','plant_code','store_name','brand',
    'device_name','serial_no','action','old_status','new_status','location','notes'
  ]);
}

// ── Generate device_id unik ──
function generateDeviceId() {
  var now = new Date();
  return 'DEV-' + now.getFullYear().toString().slice(2) +
    String(now.getMonth()+1).padStart(2,'0') +
    String(now.getDate()).padStart(2,'0') + '-' +
    Math.random().toString(36).substr(2,5).toUpperCase();
}

// ── Cari baris device di DEVICE_INVENTORY berdasarkan device_id ──
function findInventoryRow(invSheet, deviceId) {
  var lastRow = invSheet.getLastRow();
  if (lastRow < 2) return -1;
  var ids = invSheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (ids[i][0].toString() === deviceId) return i + 2;
  }
  return -1;
}

// ── Append ke LOG ──
function appendLog(logSheet, data) {
  var now = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm');
  logSheet.appendRow([
    now,
    data.deviceId    || '',
    data.plantCode   || '',
    data.storeName   || '',
    data.brand       || '',
    data.deviceName  || '',
    data.serialNo    || '',
    data.action      || '',
    data.oldStatus   || '',
    data.newStatus   || '',
    data.location    || '',
    data.notes       || ''
  ]);
}

// ── INVENTORY: Tambah device baru ──
function addDevice(payload) {
  var ss       = SpreadsheetApp.getActiveSpreadsheet();
  var invSheet = getInventorySheet(ss);
  var logSheet = getLogSheet(ss);

  var deviceId   = generateDeviceId();
  var plantCode  = (payload.plantCode  || '').toUpperCase().trim();
  var storeName  = (payload.storeName  || '').trim();
  var brand      = (payload.brand      || '').trim();
  var deviceName = (payload.deviceName || '').trim();
  var serialNo   = (payload.serialNo   || '').trim();
  var status     = (payload.status     || 'Display').trim();
  var location   = (payload.location   || '').trim();
  var notes      = (payload.notes      || '').trim();
  var now        = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm');

  invSheet.appendRow([deviceId, plantCode, storeName, brand, deviceName, serialNo, status, location, now, now, notes]);
  appendLog(logSheet, { deviceId, plantCode, storeName, brand, deviceName, serialNo, action: 'ADD', oldStatus: '', newStatus: status, location, notes });

  return { status: 'success', deviceId: deviceId, message: 'Device berhasil ditambahkan.' };
}

// ── INVENTORY: Edit status/lokasi device ──
function editDevice(payload) {
  var ss       = SpreadsheetApp.getActiveSpreadsheet();
  var invSheet = getInventorySheet(ss);
  var logSheet = getLogSheet(ss);

  var deviceId  = (payload.deviceId  || '').trim();
  var newStatus = (payload.newStatus || '').trim();
  var newLoc    = (payload.location  || '').trim();
  var notes     = (payload.notes     || '').trim();

  var targetRow = findInventoryRow(invSheet, deviceId);
  if (targetRow === -1) throw new Error('Device ID tidak ditemukan: ' + deviceId);

  var rowData    = invSheet.getRange(targetRow, 1, 1, 11).getValues()[0];
  var oldStatus  = rowData[6].toString();
  var plantCode  = rowData[1].toString();
  var storeName  = rowData[2].toString();
  var brand      = rowData[3].toString();
  var deviceName = rowData[4].toString();
  var serialNo   = rowData[5].toString();
  var now        = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm');

  if (newStatus) invSheet.getRange(targetRow, 7).setValue(newStatus);
  if (newLoc)    invSheet.getRange(targetRow, 8).setValue(newLoc);
  invSheet.getRange(targetRow, 10).setValue(now);
  if (notes)     invSheet.getRange(targetRow, 11).setValue(notes);

  appendLog(logSheet, { deviceId, plantCode, storeName, brand, deviceName, serialNo, action: 'EDIT', oldStatus, newStatus: newStatus || oldStatus, location: newLoc, notes });

  return { status: 'success', message: 'Device berhasil diupdate.' };
}

// ── INVENTORY: Retur device ke gudang ──
function returDevice(payload) {
  var ss       = SpreadsheetApp.getActiveSpreadsheet();
  var invSheet = getInventorySheet(ss);
  var logSheet = getLogSheet(ss);

  var deviceId    = (payload.deviceId    || '').trim();
  var destination = (payload.destination || 'Gudang Pusat').trim();
  var reason      = (payload.reason      || '').trim();
  var notes       = (payload.notes       || '').trim();

  var targetRow = findInventoryRow(invSheet, deviceId);
  if (targetRow === -1) throw new Error('Device ID tidak ditemukan: ' + deviceId);

  var rowData    = invSheet.getRange(targetRow, 1, 1, 11).getValues()[0];
  var oldStatus  = rowData[6].toString();
  var plantCode  = rowData[1].toString();
  var storeName  = rowData[2].toString();
  var brand      = rowData[3].toString();
  var deviceName = rowData[4].toString();
  var serialNo   = rowData[5].toString();
  var now        = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm');

  var fullNotes = reason + (notes ? ' — ' + notes : '');

  invSheet.getRange(targetRow, 7).setValue('Retur ' + destination);
  invSheet.getRange(targetRow, 8).setValue(destination);
  invSheet.getRange(targetRow, 10).setValue(now);
  invSheet.getRange(targetRow, 11).setValue(fullNotes);

  appendLog(logSheet, { deviceId, plantCode, storeName, brand, deviceName, serialNo, action: 'RETUR', oldStatus, newStatus: 'Retur ' + destination, location: destination, notes: fullNotes });

  return { status: 'success', message: 'Device berhasil diretur ke ' + destination + '.' };
}

// ── INVENTORY: Delete (hanya untuk koreksi data salah) ──
function deleteDevice(payload) {
  var ss       = SpreadsheetApp.getActiveSpreadsheet();
  var invSheet = getInventorySheet(ss);
  var logSheet = getLogSheet(ss);

  var deviceId = (payload.deviceId || '').trim();
  var reason   = (payload.reason   || 'Data salah input').trim();

  var targetRow = findInventoryRow(invSheet, deviceId);
  if (targetRow === -1) throw new Error('Device ID tidak ditemukan: ' + deviceId);

  var rowData    = invSheet.getRange(targetRow, 1, 1, 11).getValues()[0];
  var plantCode  = rowData[1].toString();
  var storeName  = rowData[2].toString();
  var brand      = rowData[3].toString();
  var deviceName = rowData[4].toString();
  var serialNo   = rowData[5].toString();
  var oldStatus  = rowData[6].toString();

  appendLog(logSheet, { deviceId, plantCode, storeName, brand, deviceName, serialNo, action: 'DELETE', oldStatus, newStatus: 'Deleted', notes: reason });
  invSheet.deleteRow(targetRow);

  return { status: 'success', message: 'Device berhasil dihapus.' };
}

// ── INVENTORY: Baca daftar device ──
function getInventory(params) {
  var ss       = SpreadsheetApp.getActiveSpreadsheet();
  var invSheet = getInventorySheet(ss);
  var lastRow  = invSheet.getLastRow();

  if (lastRow < 2) return { status: 'success', count: 0, data: [] };

  var headers = invSheet.getRange(1, 1, 1, invSheet.getLastColumn()).getValues()[0];
  var allRows = invSheet.getRange(2, 1, lastRow - 1, headers.length).getValues();

  var filterStore  = (params.store  || '').toUpperCase().trim();
  var filterBrand  = (params.brand  || '').toLowerCase().trim();
  var filterStatus = (params.status || '').toLowerCase().trim();

  var result = [];
  allRows.forEach(function(row) {
    if (!row[0]) return;
    var obj = {};
    headers.forEach(function(h, i) { obj[h] = row[i]; });
    if (filterStore  && obj.plant_code.toString().toUpperCase() !== filterStore) return;
    if (filterBrand  && obj.brand.toString().toLowerCase() !== filterBrand)       return;
    if (filterStatus && obj.status.toString().toLowerCase().indexOf(filterStatus) === -1) return;
    result.push(obj);
  });

  return { status: 'success', count: result.length, data: result };
}

// ── LOG: Baca history ──
function getLog(params) {
  var ss       = SpreadsheetApp.getActiveSpreadsheet();
  var logSheet = getLogSheet(ss);
  var lastRow  = logSheet.getLastRow();

  if (lastRow < 2) return { status: 'success', count: 0, data: [] };

  var headers = logSheet.getRange(1, 1, 1, logSheet.getLastColumn()).getValues()[0];
  var allRows = logSheet.getRange(2, 1, lastRow - 1, headers.length).getValues();

  var filterStore  = (params.store  || '').toUpperCase().trim();
  var filterBrand  = (params.brand  || '').toLowerCase().trim();
  var filterAction = (params.action_filter || '').toUpperCase().trim();
  var limit        = parseInt(params.limit || '100');

  var result = [];
  for (var i = allRows.length - 1; i >= 0; i--) {
    if (!allRows[i][0]) continue;
    var obj = {};
    headers.forEach(function(h, idx) { obj[h] = allRows[i][idx]; });
    if (filterStore  && obj.plant_code.toString().toUpperCase() !== filterStore) continue;
    if (filterBrand  && obj.brand.toString().toLowerCase() !== filterBrand)       continue;
    if (filterAction && obj.action.toString().toUpperCase() !== filterAction)     continue;
    result.push(obj);
    if (result.length >= limit) break;
  }

  return { status: 'success', count: result.length, data: result };
}

// ── TRIGGER: dipanggil otomatis saat Google Form disubmit ──
function onFormSubmit(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) { Logger.log('ERROR: Sheet tidak ditemukan: ' + SHEET_NAME); return; }
    const formData = e.namedValues;
    const plantCode = ((formData['Plant Code'] || [''])[0]).toString().trim().toUpperCase();
    if (!plantCode) { Logger.log('ERROR: Plant Code kosong'); return; }
    updateMasterSheet(sheet, formData, plantCode);
    Logger.log('SUCCESS: Updated plant code ' + plantCode);
  } catch (err) {
    Logger.log('ERROR onFormSubmit: ' + err.toString());
  }
}

// ── UPDATE BARIS DI SHEET BERDASARKAN PLANT CODE ──
function updateMasterSheet(sheet, formData, plantCode, storeNameHint) {
  const now     = new Date();
  const tz      = 'Asia/Jakarta';
  const submitMonth = Utilities.formatDate(now, tz, 'yyyy-MM');   // e.g. "2026-07"
  const submitTs    = Utilities.formatDate(now, tz, 'dd MMM yyyy HH:mm');

  // ── Pastikan kolom Submit_Month ada di header ──
  let lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const headerMap = {};
  headers.forEach(function(h, i) {
    if (h) headerMap[h.toString().toLowerCase().trim()] = i + 1;
  });
  if (!headerMap['submit_month']) {
    lastCol++;
    sheet.getRange(1, lastCol).setValue('Submit_Month');
    headerMap['submit_month'] = lastCol;
  }

  // ── Cari storeName dari baris manapun yang punya Plant Code ini ──
  const allRows = sheet.getDataRange().getValues();
  let storeName = storeNameHint || plantCode;
  const pcColIdx = headerMap['plant code'];
  const snColIdx = headerMap['store name'];
  if (pcColIdx && snColIdx) {
    for (let i = 1; i < allRows.length; i++) {
      if (allRows[i][pcColIdx - 1].toString().trim().toUpperCase() === plantCode) {
        storeName = allRows[i][snColIdx - 1].toString() || plantCode;
        break;
      }
    }
  }

  // ── Cari baris bulan ini untuk plant code ini (update jika sudah ada) ──
  const smColIdx = headerMap['submit_month'];
  let targetRow = -1;
  let fallbackRow = -1; // baris dengan PC sama tapi Submit_Month kosong
  for (let i = 1; i < allRows.length; i++) {
    const rowPc = (pcColIdx ? allRows[i][pcColIdx - 1] : allRows[i][0]).toString().trim().toUpperCase();
    if (rowPc !== plantCode) continue;
    const smRaw = smColIdx ? allRows[i][smColIdx - 1] : '';
    const rowSm = smRaw instanceof Date
      ? Utilities.formatDate(smRaw, 'Asia/Jakarta', 'yyyy-MM')
      : (smRaw || '').toString().trim();
    if (rowSm === submitMonth) { targetRow = i + 1; break; }
    if (!rowSm && fallbackRow === -1) fallbackRow = i + 1; // baris kosong Submit_Month
  }

  // ── Kalau belum ada baris bulan ini → pakai fallback atau append baris baru ──
  if (targetRow === -1) {
    if (fallbackRow !== -1) {
      targetRow = fallbackRow; // pakai baris existing yang Submit_Month-nya kosong
    } else {
      targetRow = sheet.getLastRow() + 1;
      if (pcColIdx) sheet.getRange(targetRow, pcColIdx).setValue(plantCode);
      if (snColIdx) sheet.getRange(targetRow, snColIdx).setValue(storeName);
    }
    sheet.getRange(targetRow, smColIdx).setValue(submitMonth);
  }

  // ── Cek apakah Last Submit existing masih dalam window yang valid ──
  const windowStart = new Date(SUBMIT_WINDOW_START);
  const lastSubmitColCheck = headerMap['last submit'];
  let isNewWindow = true; // default: anggap submit baru / fresh
  if (lastSubmitColCheck && targetRow <= sheet.getLastRow()) {
    const existingLastSubmitRaw = sheet.getRange(targetRow, lastSubmitColCheck).getValue();
    if (existingLastSubmitRaw) {
      const existingLastSubmitDate = new Date(existingLastSubmitRaw);
      if (!isNaN(existingLastSubmitDate.getTime()) && existingLastSubmitDate >= windowStart) {
        isNewWindow = false; // Last Submit sudah dalam window → lakukan merge (partial submit)
      }
    }
  }

  // ── Tulis field-field dari formData ──
  // Jika isNewWindow = true → overwrite bersih (data lama dianggap tidak valid)
  // Jika isNewWindow = false → merge (partial submit dalam window yang sama)
  const skipFields = ['plant code', 'store name', 'timestamp', 'submit_month'];
  let currentLastCol = sheet.getLastColumn();

  // Baca nilai existing di baris target (hanya untuk merge)
  const existingVals = (!isNewWindow && targetRow <= sheet.getLastRow())
    ? sheet.getRange(targetRow, 1, 1, currentLastCol).getValues()[0]
    : [];

  Object.keys(formData).forEach(function(fieldName) {
    const fKey = fieldName.toLowerCase().trim();
    if (skipFields.indexOf(fKey) !== -1) return;
    let colIdx = headerMap[fKey];
    if (!colIdx) {
      currentLastCol++;
      sheet.getRange(1, currentLastCol).setValue(fieldName);
      headerMap[fKey] = currentLastCol;
      colIdx = currentLastCol;
    }
    const rawVal = (formData[fieldName][0] || '').toString().trim();
    const isTextCol = fKey.endsWith('_devicestatus') || fKey.endsWith('_foto') ||
                      fKey.endsWith('_wallbay_foto') || fKey.endsWith('_ldu_foto');
    if (isTextCol) {
      if (rawVal !== '') sheet.getRange(targetRow, colIdx).setValue(rawVal);
    } else {
      const numVal = parseInt(rawVal, 10);
      if (isNewWindow) {
        // Overwrite bersih — tulis nilai baru langsung (0 pun ditulis)
        sheet.getRange(targetRow, colIdx).setValue(isNaN(numVal) ? 0 : numVal);
      } else {
        // Merge partial submit — pertahankan nilai terbesar
        const existingNum = parseInt((existingVals[colIdx - 1] || '0').toString(), 10) || 0;
        if (!isNaN(numVal) && numVal > 0) {
          sheet.getRange(targetRow, colIdx).setValue(numVal);
        } else if (existingNum > 0) {
          // Pertahankan nilai existing
        } else {
          sheet.getRange(targetRow, colIdx).setValue(0);
        }
      }
    }
  });

  // ── Update Last Submit & Status ──
  const lastSubmitCol = headerMap['last submit'];
  const statusCol     = headerMap['status'];
  if (lastSubmitCol) sheet.getRange(targetRow, lastSubmitCol).setValue(submitTs);
  if (statusCol)     sheet.getRange(targetRow, statusCol).setValue('Submitted');
  sheet.getRange(targetRow, smColIdx).setValue(submitMonth);

  return { success: true, storeName: storeName, submitMonth: submitMonth };
}

// ── Helper: get folder by name, buat jika belum ada ──
function getOrCreateFolder(parentFolder, name) {
  var iter = parentFolder.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parentFolder.createFolder(name);
}

// Reverse-geocode lat/lng → alamat pakai Maps Service bawaan Apps Script.
// Soft-fail: kalau quota habis / service error, alamat kosong tapi lat/lng tetap disimpan.
function reverseGeocodeSafe(lat, lng) {
  try {
    var geo = Maps.newGeocoder().reverseGeocode(lat, lng);
    if (geo && geo.results && geo.results.length > 0) {
      return geo.results[0].formatted_address || '';
    }
  } catch (e) {
    Logger.log('reverseGeocode error: ' + e.message);
  }
  return '';
}

// ── Upload foto ke Drive ──
function uploadFotoToDrive(payload) {
  var plantCode = (payload.plantCode || '').toUpperCase().trim();
  var storeName = (payload.storeName || plantCode).trim();
  var brand     = (payload.brand || '').trim();
  var type      = (payload.type  || '').trim();
  var fileData  = payload.fileData || '';
  var fileName  = payload.fileName || (brand + '_' + type + '.jpg');
  var meta      = payload.meta || null;

  if (!meta || typeof meta.lat !== 'number' || typeof meta.lng !== 'number' || !meta.takenAt) {
    return { status: 'error', message: 'Metadata foto (GPS/tanggal EXIF) tidak lengkap. Ambil foto langsung dari kamera.' };
  }
  var takenAtMs = new Date(meta.takenAt).getTime();
  if (isNaN(takenAtMs)) {
    return { status: 'error', message: 'Format tanggal EXIF foto tidak valid.' };
  }
  var ageMin = (Date.now() - takenAtMs) / 60000;
  if (ageMin > FOTO_MAX_AGE_MIN || ageMin < -5) {
    var batas = FOTO_MAX_AGE_MIN >= 60
      ? (FOTO_MAX_AGE_MIN / 60) + ' jam'
      : FOTO_MAX_AGE_MIN + ' menit';
    return { status: 'error', message: 'Foto harus baru diambil (maks ' + batas + ' sebelum upload). Ambil ulang foto dari kamera.' };
  }

  var base64 = fileData.replace(/^data:image\/\w+;base64,/, '');
  var blob   = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', fileName);
  var root   = DriveApp.getFolderById(FOTO_ROOT_FOLDER_ID);
  var now    = new Date();
  var monthFolder = getOrCreateFolder(root, Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy-MM MMMM'));
  var tokoFolder  = getOrCreateFolder(monthFolder, plantCode + ' ' + storeName);

  var existing = tokoFolder.getFilesByName(fileName);
  while (existing.hasNext()) existing.next().setTrashed(true);

  var file = tokoFolder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var resultMeta = null;
  if (meta && typeof meta.lat === 'number' && typeof meta.lng === 'number') {
    resultMeta = {
      takenAt: meta.takenAt || '',
      device:  meta.device  || '',
      lat:     meta.lat,
      lng:     meta.lng,
      address: reverseGeocodeSafe(meta.lat, meta.lng)
    };
  }

  return {
    status: 'success',
    url: 'https://drive.google.com/file/d/' + file.getId() + '/view',
    fileId: file.getId(),
    meta: resultMeta
  };
}

// ── Simpan URL foto / DeviceStatus ke kolom sheet ──
function saveFotoUrls(payload) {
  var plantCode = (payload.plantCode || '').toUpperCase().trim();
  var fotoMap   = payload.fotoMap || {};

  var ss      = SpreadsheetApp.getActiveSpreadsheet();
  var sheet   = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet tidak ditemukan');

  var lastCol = sheet.getLastColumn();
  var lastRow = sheet.getLastRow();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var headerMap = {};
  headers.forEach(function(h, i) { if (h) headerMap[h.toString().trim()] = i + 1; });

  var pcColIdx = headerMap['Plant Code'];
  var smColIdx = headerMap['Submit_Month'];
  var submitMonth = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');

  var allRows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var targetRow = -1;
  var emptyMonthRow = -1; // baris Plant Code sama dgn Submit_Month kosong (belum pernah submit bulan manapun)
  for (var i = 0; i < allRows.length; i++) {
    var rowPc = (pcColIdx ? allRows[i][pcColIdx - 1] : allRows[i][0]).toString().trim().toUpperCase();
    if (rowPc !== plantCode) continue;
    var smRaw = smColIdx ? allRows[i][smColIdx - 1] : '';
    var rowSm = smRaw instanceof Date
      ? Utilities.formatDate(smRaw, 'Asia/Jakarta', 'yyyy-MM')
      : (smRaw || '').toString().trim();
    // Cocokkan baris bulan aktif ini, agar foto/DeviceStatus tersimpan di baris yang sama
    // dengan submit angka LDU (updateMasterSheet), bukan baris bulan lama toko yang sama.
    if (rowSm === submitMonth) { targetRow = i + 2; break; }
    if (!rowSm && emptyMonthRow === -1) emptyMonthRow = i + 2; // hanya baris kosong yang boleh jadi fallback
  }
  if (targetRow === -1) targetRow = emptyMonthRow;
  // Jangan pernah jatuh ke baris bulan lama yang sudah terisi — itu akan menimpa data bulan lain.
  if (targetRow === -1) throw new Error('Baris submit bulan ' + submitMonth + ' belum ditemukan untuk Plant Code: ' + plantCode + ' (submit checklist LDU dulu sebelum upload foto)');

  Object.keys(fotoMap).forEach(function(colName) {
    var colIdx = headerMap[colName];
    if (!colIdx) {
      lastCol++;
      sheet.getRange(1, lastCol).setValue(colName);
      headerMap[colName] = lastCol;
      colIdx = lastCol;
    }
    sheet.getRange(targetRow, colIdx).setValue(fotoMap[colName] || '');
  });

  return { status: 'success', updated: Object.keys(fotoMap).length };
}

// ── Device Issues: kumpulkan semua device Tidak Display / Rusak dari master sheet ──
// Sheet ERA-PLANOGRAM punya 1 baris per (toko, Submit_Month) — histori semua bulan tersimpan
// sekaligus di sheet yang sama. Supaya angka Device Issues tidak menyesatkan (ikut menghitung
// status device dari submission bulan-bulan lama yang belum di-refresh), hanya baris dengan
// Submit_Month = bulan aktif DAN Status = Submitted yang dihitung — sama seperti logic filter
// bulan aktif di handler utama (lihat readMonth/activeMonth di doGet). Baris bulan lama tetap
// utuh di sheet untuk histori, cuma tidak ikut dihitung di sini.
function getIssues(ss, params) {
  var sheet   = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return { status: 'error', message: 'Sheet tidak ditemukan' };

  var allData = sheet.getDataRange().getValues();
  var headers = allData[0].map(function(h) { return h.toString().trim(); });

  // Temukan kolom _DeviceStatus
  var dsColIdxs = []; // { col: idx, brand: "Honor" }
  headers.forEach(function(h, idx) {
    var m = h.match(/^(.+)_DeviceStatus$/i);
    if (m) dsColIdxs.push({ idx: idx, brand: m[1] });
  });

  // Temukan kolom store name, plant code, last submit, submit month, status
  var storeNameIdx   = headers.indexOf('Store Name');
  var plantCodeIdx   = headers.indexOf('Plant Code');
  var lastSubmitIdx  = headers.indexOf('Last Submit');
  var submitMonthIdx = headers.indexOf('Submit_Month');
  var statusIdx      = headers.indexOf('Status');

  function readMonth(val) {
    if (!val) return '';
    if (val instanceof Date) return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM');
    return val.toString().trim();
  }

  var activeMonth = (params.month || '').trim() || rakMonthNow();

  var issues = [];
  for (var i = 1; i < allData.length; i++) {
    var row = allData[i];
    if (!row[plantCodeIdx]) continue;
    if (statusIdx > -1 && row[statusIdx] !== 'Submitted') continue;
    if (submitMonthIdx > -1 && readMonth(row[submitMonthIdx]) !== activeMonth) continue;

    var plantCode = row[plantCodeIdx].toString().trim();
    var storeName = row[storeNameIdx] ? row[storeNameIdx].toString().trim() : plantCode;
    var lastSubmit = row[lastSubmitIdx] ? row[lastSubmitIdx].toString() : '';

    dsColIdxs.forEach(function(ds) {
      var raw = row[ds.idx] ? row[ds.idx].toString().trim() : '';
      if (!raw) return;
      var parsed;
      try { parsed = JSON.parse(raw); } catch(e) { return; }
      Object.keys(parsed).forEach(function(deviceKey) {
        var val    = parsed[deviceKey] || '';
        var parts  = val.split('|');
        var status = parts[0].trim();
        var note   = parts.slice(1).join('|').trim();
        if (status === 'tidak' || status === 'rusak') {
          issues.push({
            plantCode:  plantCode,
            storeName:  storeName,
            brand:      ds.brand,
            device:     deviceKey,
            status:     status,
            note:       note,
            lastSubmit: lastSubmit
          });
        }
      });
    });
  }

  return { status: 'success', count: issues.length, activeMonth: activeMonth, data: issues };
}

// ============================================================
// RAK AKSESORIS SAMSUNG — halaman rak-samsung.html
// 1 baris per (submit_month, plant_code) di sheet RAK_SAMSUNG; detail per aksesoris ada di items_json.
// Foto disimpan di Drive: <FOTO_ROOT>/Rak Aksesoris Samsung/<yyyy-MM MMMM>/<plant> <toko>/<itemKey>.jpg
// ============================================================
const RAK_SHEET   = 'RAK_SAMSUNG';
const RAK_FOLDER  = 'Rak Aksesoris Samsung';
const RAK_HEADERS = ['submit_month','plant_code','store_name','first_submit','last_updated',
                     'qty_actual','qty_target','items_kurang','foto_count','items_json'];

function rakNowStr() { return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss'); }
function rakMonthNow() { return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM'); }

function getRakSheet(ss) {
  var existed = !!ss.getSheetByName(RAK_SHEET);
  var sheet = getOrCreateSheetWithHeaders(ss, RAK_SHEET, RAK_HEADERS);
  // Kolom submit_month/plant_code/tanggal harus teks murni — kalau tidak, "2026-09" dibaca Sheets sebagai tanggal.
  if (!existed) sheet.getRange(1, 1, sheet.getMaxRows(), 5).setNumberFormat('@');
  return sheet;
}

// ── Upload 1 foto aksesoris ke Drive (validasi GPS + umur foto sama seperti uploadFotoToDrive) ──
function uploadRakFoto(payload) {
  var plantCode = (payload.plantCode || '').toUpperCase().trim();
  var storeName = (payload.storeName || plantCode).trim();
  var itemKey   = (payload.itemKey || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  var fileData  = payload.fileData || '';
  var meta      = payload.meta || null;

  if (!plantCode || !itemKey || !fileData) return { status: 'error', message: 'Data upload tidak lengkap.' };
  if (!meta || typeof meta.lat !== 'number' || typeof meta.lng !== 'number' || !meta.takenAt) {
    return { status: 'error', message: 'Metadata foto (GPS/tanggal) tidak lengkap. Ambil foto langsung dari kamera.' };
  }
  var takenAtMs = new Date(meta.takenAt).getTime();
  if (isNaN(takenAtMs)) return { status: 'error', message: 'Format tanggal foto tidak valid.' };
  var ageMin = (Date.now() - takenAtMs) / 60000;
  if (ageMin > FOTO_MAX_AGE_MIN || ageMin < -5) {
    var batas = FOTO_MAX_AGE_MIN >= 60 ? (FOTO_MAX_AGE_MIN / 60) + ' jam' : FOTO_MAX_AGE_MIN + ' menit';
    return { status: 'error', message: 'Foto harus baru diambil (maks ' + batas + ' sebelum upload). Ambil ulang foto dari kamera.' };
  }

  var base64 = fileData.replace(/^data:image\/\w+;base64,/, '');
  var blob   = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', itemKey + '.jpg');

  var root        = DriveApp.getFolderById(FOTO_ROOT_FOLDER_ID);
  var rakFolder   = getOrCreateFolder(root, RAK_FOLDER);
  var monthFolder = getOrCreateFolder(rakFolder, Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM MMMM'));
  var tokoFolder  = getOrCreateFolder(monthFolder, plantCode + ' ' + storeName);

  var existing = tokoFolder.getFilesByName(itemKey + '.jpg');
  while (existing.hasNext()) existing.next().setTrashed(true);

  var file = tokoFolder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return {
    status: 'success',
    url: 'https://drive.google.com/file/d/' + file.getId() + '/view',
    fileId: file.getId(),
    meta: { takenAt: meta.takenAt, device: meta.device || '', lat: meta.lat, lng: meta.lng,
            address: reverseGeocodeSafe(meta.lat, meta.lng) }
  };
}

// ── Simpan / update data Rak Aksesoris Samsung toko untuk bulan berjalan ──
function saveRakSamsung(payload) {
  var plantCode = (payload.plantCode || '').toUpperCase().trim();
  var storeName = (payload.storeName || plantCode).toString().trim();
  var items     = payload.items;
  if (!plantCode) return { status: 'error', message: 'Plant Code kosong' };
  if (!Array.isArray(items) || items.length === 0 || items.length > 60) return { status: 'error', message: 'Daftar item tidak valid' };

  // Bersihkan & hitung ulang qty di server (jangan percaya angka dari browser)
  var qtyActual = 0, qtyTarget = 0, kurang = 0, fotoCount = 0;
  var clean = items.map(function(it) {
    var target   = Math.max(1, parseInt(it.target, 10) || 1);
    var hasPhoto = !!(it.photoUrl && String(it.photoUrl).indexOf('https://drive.google.com/') === 0);
    var ok       = (Array.isArray(it.ok) ? it.ok : []).slice(0, target).map(function(v) { return !!v; });
    var qty      = hasPhoto ? Math.min(target, ok.filter(Boolean).length) : 0;
    qtyTarget += target; qtyActual += qty;
    if (qty < target) kurang++;
    if (hasPhoto) fotoCount++;
    var m = it.meta || null;
    return {
      key: String(it.key || '').slice(0, 60), name: String(it.name || '').slice(0, 80),
      target: target, types: Array.isArray(it.types) ? it.types.map(String).slice(0, 8) : [],
      ok: ok, qty: qty,
      photoUrl: hasPhoto ? String(it.photoUrl) : '', fileId: hasPhoto ? String(it.fileId || '') : '',
      meta: (hasPhoto && m) ? { takenAt: m.takenAt || '', device: m.device || '', lat: m.lat, lng: m.lng, address: m.address || '' } : null
    };
  });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getRakSheet(ss);
    var month = rakMonthNow();
    var now   = rakNowStr();

    var lastRow = sheet.getLastRow(), rowIdx = -1, firstSubmit = now;
    if (lastRow > 1) {
      var keys = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
      for (var i = 0; i < keys.length; i++) {
        if (rmdReadMonth(keys[i][0]) === month && String(keys[i][1]).trim().toUpperCase() === plantCode) {
          rowIdx = i + 2;
          firstSubmit = keys[i][3] ? keys[i][3].toString() : now;
          break;
        }
      }
    }
    var values = [month, plantCode, storeName, firstSubmit, now, qtyActual, qtyTarget, kurang, fotoCount, JSON.stringify(clean)];
    if (rowIdx === -1) rowIdx = lastRow + 1;
    sheet.getRange(rowIdx, 1, 1, RAK_HEADERS.length).setValues([values]);
    return { status: 'success', month: month, qtyActual: qtyActual, qtyTarget: qtyTarget, itemsKurang: kurang, fotoCount: fotoCount };
  } finally {
    lock.releaseLock();
  }
}

// ── Baca data Rak Samsung. ?store=S041&month=2026-09 → 1 toko; tanpa store → semua toko di bulan itu ──
// Respons juga memuat availableMonths (bulan yang ada datanya + bulan berjalan, terbaru dulu) dan
// lastByStore (submit terakhir tiap toko di bulan mana pun, untuk toko yang belum submit bulan ini).
function rakStr(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  return v ? v.toString() : '';
}
function getRakSamsung(params) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(RAK_SHEET);
  var month = (params.month || '').toString().trim() || rakMonthNow();
  var store = (params.store || '').toString().trim().toUpperCase();
  if (!sheet || sheet.getLastRow() < 2) {
    return { status: 'success', month: month, availableMonths: [rakMonthNow()], lastByStore: {}, data: store ? null : [] };
  }

  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, RAK_HEADERS.length).getValues();
  var months = {}, lastByStore = {};
  months[rakMonthNow()] = true;
  rows.forEach(function(r) {
    var m = rmdReadMonth(r[0]); if (!m) return;
    months[m] = true;
    var pc = String(r[1]).trim().toUpperCase(), lu = rakStr(r[4]);
    if (pc && lu > (lastByStore[pc] || '')) lastByStore[pc] = lu;
  });
  var availableMonths = Object.keys(months).sort().reverse();

  var out = [];
  rows.forEach(function(r) {
    if (rmdReadMonth(r[0]) !== month) return;
    if (store && String(r[1]).trim().toUpperCase() !== store) return;
    var items = [];
    try { items = JSON.parse(r[9] || '[]'); } catch (e) {}
    out.push({
      month: month, plantCode: String(r[1]).trim(), storeName: r[2],
      firstSubmit: rakStr(r[3]), lastUpdated: rakStr(r[4]),
      qtyActual: r[5], qtyTarget: r[6], itemsKurang: r[7], fotoCount: r[8], items: items
    });
  });
  return { status: 'success', month: month, availableMonths: availableMonths, lastByStore: lastByStore, data: store ? (out[0] || null) : out };
}

// ============================================================
// RAK AKSESORIS ERAFONE — halaman rak-erafone.html
// Struktur identik dengan RAK_SAMSUNG di atas, hanya sheet/folder Drive beda.
// Universe toko Erafone TIDAK pakai katalog statis seperti rak-samsung.json —
// diturunkan dinamis dari sheet master (CONFIG.detectBrandToko di sisi client).
// Daftar brand aksesoris (rak-erafone.json) ada 95 brand — tidak semua toko punya semua brand,
// jadi tiap item punya field "selected" (dikirim dari client, lihat Step "Pilih Brand" di
// rak-erafone.js) menandai brand mana yang memang dipajang toko ini; field ini disimpan balik
// ke items_json supaya pilihan brand toko ter-ingat otomatis bulan berikutnya.
// ============================================================
const ERAFONE_SHEET   = 'RAK_ERAFONE';
const ERAFONE_FOLDER  = 'Rak Aksesoris Erafone';
const ERAFONE_HEADERS = ['submit_month','plant_code','store_name','first_submit','last_updated',
                         'qty_actual','qty_target','items_kurang','foto_count','items_json','wall_json'];
const ERAFONE_WALL_MAX = 10;   // maks foto Wall Aksesoris per toko per bulan (kolom wall_json)

function getErafoneSheet(ss) {
  var existed = !!ss.getSheetByName(ERAFONE_SHEET);
  var sheet = getOrCreateSheetWithHeaders(ss, ERAFONE_SHEET, ERAFONE_HEADERS);
  if (!existed) sheet.getRange(1, 1, sheet.getMaxRows(), 5).setNumberFormat('@');
  // Sheet lama dibuat sebelum kolom wall_json ada: tambahkan header yang belum ada di baris 1.
  var hdr = sheet.getRange(1, 1, 1, ERAFONE_HEADERS.length).getValues()[0];
  ERAFONE_HEADERS.forEach(function(h, i) {
    if (!hdr[i]) sheet.getRange(1, i + 1).setValue(h).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  });
  return sheet;
}

// ── Upload 1 foto aksesoris Erafone ke Drive (validasi sama seperti uploadRakFoto) ──
function uploadErafoneFoto(payload) {
  var plantCode = (payload.plantCode || '').toUpperCase().trim();
  var storeName = (payload.storeName || plantCode).trim();
  var itemKey   = (payload.itemKey || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  var fileData  = payload.fileData || '';
  var meta      = payload.meta || null;

  if (!plantCode || !itemKey || !fileData) return { status: 'error', message: 'Data upload tidak lengkap.' };
  if (!meta || typeof meta.lat !== 'number' || typeof meta.lng !== 'number' || !meta.takenAt) {
    return { status: 'error', message: 'Metadata foto (GPS/tanggal) tidak lengkap. Ambil foto langsung dari kamera.' };
  }
  var takenAtMs = new Date(meta.takenAt).getTime();
  if (isNaN(takenAtMs)) return { status: 'error', message: 'Format tanggal foto tidak valid.' };
  var ageMin = (Date.now() - takenAtMs) / 60000;
  if (ageMin > FOTO_MAX_AGE_MIN || ageMin < -5) {
    var batas = FOTO_MAX_AGE_MIN >= 60 ? (FOTO_MAX_AGE_MIN / 60) + ' jam' : FOTO_MAX_AGE_MIN + ' menit';
    return { status: 'error', message: 'Foto harus baru diambil (maks ' + batas + ' sebelum upload). Ambil ulang foto dari kamera.' };
  }

  var base64 = fileData.replace(/^data:image\/\w+;base64,/, '');
  var blob   = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', itemKey + '.jpg');

  var root        = DriveApp.getFolderById(FOTO_ROOT_FOLDER_ID);
  var erafoneFolder = getOrCreateFolder(root, ERAFONE_FOLDER);
  var monthFolder = getOrCreateFolder(erafoneFolder, Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM MMMM'));
  var tokoFolder  = getOrCreateFolder(monthFolder, plantCode + ' ' + storeName);

  var existing = tokoFolder.getFilesByName(itemKey + '.jpg');
  while (existing.hasNext()) existing.next().setTrashed(true);

  var file = tokoFolder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return {
    status: 'success',
    url: 'https://drive.google.com/file/d/' + file.getId() + '/view',
    fileId: file.getId(),
    meta: { takenAt: meta.takenAt, device: meta.device || '', lat: meta.lat, lng: meta.lng,
            address: reverseGeocodeSafe(meta.lat, meta.lng) }
  };
}

// ── Simpan / update data Rak Aksesoris Erafone toko untuk bulan berjalan ──
function saveRakErafone(payload) {
  var plantCode = (payload.plantCode || '').toUpperCase().trim();
  var storeName = (payload.storeName || plantCode).toString().trim();
  var items     = payload.items;
  if (!plantCode) return { status: 'error', message: 'Plant Code kosong' };
  if (!Array.isArray(items) || items.length === 0 || items.length > 120) return { status: 'error', message: 'Daftar item tidak valid' };

  var gudangNoFoto = items.filter(function(it) {
    var hasPhoto = !!(it.photoUrl && String(it.photoUrl).indexOf('https://drive.google.com/') === 0);
    return !!it.gudang && !hasPhoto;
  });
  if (gudangNoFoto.length > 0) {
    return { status: 'error', message: 'Brand berstatus Gudang wajib ada foto: ' + gudangNoFoto.map(function(it) { return it.name || it.key; }).join(', ') };
  }

  var qtyActual = 0, qtyTarget = 0, kurang = 0, fotoCount = 0;
  var clean = items.map(function(it) {
    var target   = Math.max(1, parseInt(it.target, 10) || 1);
    var hasPhoto = !!(it.photoUrl && String(it.photoUrl).indexOf('https://drive.google.com/') === 0);
    var ok       = (Array.isArray(it.ok) ? it.ok : []).slice(0, target).map(function(v) { return !!v; });
    var qty      = hasPhoto ? Math.min(target, ok.filter(Boolean).length) : 0;
    qtyTarget += target; qtyActual += qty;
    if (qty < target) kurang++;
    if (hasPhoto) fotoCount++;
    var m = it.meta || null;
    var gudang = !!it.gudang;
    return {
      key: String(it.key || '').slice(0, 60), name: String(it.name || '').slice(0, 80),
      target: target, types: Array.isArray(it.types) ? it.types.map(String).slice(0, 8) : [],
      ok: ok, qty: qty, selected: !!it.selected,
      photoUrl: hasPhoto ? String(it.photoUrl) : '', fileId: hasPhoto ? String(it.fileId || '') : '',
      meta: (hasPhoto && m) ? { takenAt: m.takenAt || '', device: m.device || '', lat: m.lat, lng: m.lng, address: m.address || '' } : null,
      gudang: gudang, gudangQty: gudang ? Math.max(0, parseInt(it.gudangQty, 10) || 0) : 0
    };
  });

  // Foto Wall Aksesoris (opsional, maks ERAFONE_WALL_MAX): hanya link Drive yang valid disimpan.
  var wall = (Array.isArray(payload.wall) ? payload.wall : []).filter(function(w) {
    return w && w.photoUrl && String(w.photoUrl).indexOf('https://drive.google.com/') === 0;
  }).slice(0, ERAFONE_WALL_MAX).map(function(w, i) {
    var m = w.meta || null;
    return { slot: i + 1, photoUrl: String(w.photoUrl), fileId: String(w.fileId || ''),
             meta: m ? { takenAt: m.takenAt || '', device: m.device || '', lat: m.lat, lng: m.lng, address: m.address || '' } : null };
  });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getErafoneSheet(ss);
    var month = rakMonthNow();
    var now   = rakNowStr();

    var lastRow = sheet.getLastRow(), rowIdx = -1, firstSubmit = now;
    if (lastRow > 1) {
      var keys = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
      for (var i = 0; i < keys.length; i++) {
        if (rmdReadMonth(keys[i][0]) === month && String(keys[i][1]).trim().toUpperCase() === plantCode) {
          rowIdx = i + 2;
          firstSubmit = keys[i][3] ? keys[i][3].toString() : now;
          break;
        }
      }
    }
    var values = [month, plantCode, storeName, firstSubmit, now, qtyActual, qtyTarget, kurang, fotoCount, JSON.stringify(clean), JSON.stringify(wall)];
    if (rowIdx === -1) rowIdx = lastRow + 1;
    sheet.getRange(rowIdx, 1, 1, ERAFONE_HEADERS.length).setValues([values]);
    return { status: 'success', month: month, qtyActual: qtyActual, qtyTarget: qtyTarget, itemsKurang: kurang, fotoCount: fotoCount, wallCount: wall.length };
  } finally {
    lock.releaseLock();
  }
}

// ── Baca data Rak Erafone. ?store=S041&month=2026-09 → 1 toko; tanpa store → semua toko di bulan itu ──
function getRakErafone(params) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(ERAFONE_SHEET);
  var month = (params.month || '').toString().trim() || rakMonthNow();
  var store = (params.store || '').toString().trim().toUpperCase();
  if (!sheet || sheet.getLastRow() < 2) {
    return { status: 'success', month: month, availableMonths: [rakMonthNow()], lastByStore: {}, data: store ? null : [] };
  }

  var nCols = Math.max(10, Math.min(ERAFONE_HEADERS.length, sheet.getLastColumn()));   // sheet lama: belum ada wall_json
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, nCols).getValues();
  var months = {}, lastByStore = {};
  months[rakMonthNow()] = true;
  rows.forEach(function(r) {
    var m = rmdReadMonth(r[0]); if (!m) return;
    months[m] = true;
    var pc = String(r[1]).trim().toUpperCase(), lu = rakStr(r[4]);
    if (pc && lu > (lastByStore[pc] || '')) lastByStore[pc] = lu;
  });
  var availableMonths = Object.keys(months).sort().reverse();

  var out = [];
  rows.forEach(function(r) {
    if (rmdReadMonth(r[0]) !== month) return;
    if (store && String(r[1]).trim().toUpperCase() !== store) return;
    var items = [];
    try { items = JSON.parse(r[9] || '[]'); } catch (e) {}
    var wall = [];
    try { wall = JSON.parse(r[10] || '[]'); } catch (e) {}
    out.push({
      month: month, plantCode: String(r[1]).trim(), storeName: r[2],
      firstSubmit: rakStr(r[3]), lastUpdated: rakStr(r[4]),
      qtyActual: r[5], qtyTarget: r[6], itemsKurang: r[7], fotoCount: r[8], items: items, wall: wall
    });
  });
  return { status: 'success', month: month, availableMonths: availableMonths, lastByStore: lastByStore, data: store ? (out[0] || null) : out };
}

// ============================================================
// WALL BRANDING ERAFONE — halaman wall-branding.html
// Struktur identik dengan RAK_ERAFONE di atas, hanya sheet/folder Drive beda dan tiap item
// punya field tambahan "lebar" & "tinggi" (angka cm, konsep sama seperti modul Wallbay) yang diisi manual per toko.
// Item = titik lokasi branding (bukan per brand HP): Wallbranding Instore, Pilar, Kasir, Custom.
// Scope toko sama seperti Rak Erafone: diturunkan dinamis dari sheet master via detectBrandToko.
// ============================================================
const WALL_BRANDING_SHEET  = 'WALL_BRANDING';
const WALL_BRANDING_FOLDER = 'Wall Branding Erafone';
const WALL_BRANDING_HEADERS = ['submit_month','plant_code','store_name','first_submit','last_updated',
                               'qty_actual','qty_target','items_kurang','foto_count','items_json'];

function getWallBrandingSheet(ss) {
  var existed = !!ss.getSheetByName(WALL_BRANDING_SHEET);
  var sheet = getOrCreateSheetWithHeaders(ss, WALL_BRANDING_SHEET, WALL_BRANDING_HEADERS);
  if (!existed) sheet.getRange(1, 1, sheet.getMaxRows(), 5).setNumberFormat('@');
  return sheet;
}

// ── Upload 1 foto titik Wall Branding ke Drive (validasi sama seperti uploadRakFoto) ──
function uploadWallBrandingFoto(payload) {
  var plantCode = (payload.plantCode || '').toUpperCase().trim();
  var storeName = (payload.storeName || plantCode).trim();
  var itemKey   = (payload.itemKey || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  var fileData  = payload.fileData || '';
  var meta      = payload.meta || null;

  if (!plantCode || !itemKey || !fileData) return { status: 'error', message: 'Data upload tidak lengkap.' };
  if (!meta || typeof meta.lat !== 'number' || typeof meta.lng !== 'number' || !meta.takenAt) {
    return { status: 'error', message: 'Metadata foto (GPS/tanggal) tidak lengkap. Ambil foto langsung dari kamera.' };
  }
  var takenAtMs = new Date(meta.takenAt).getTime();
  if (isNaN(takenAtMs)) return { status: 'error', message: 'Format tanggal foto tidak valid.' };
  var ageMin = (Date.now() - takenAtMs) / 60000;
  if (ageMin > FOTO_MAX_AGE_MIN || ageMin < -5) {
    var batas = FOTO_MAX_AGE_MIN >= 60 ? (FOTO_MAX_AGE_MIN / 60) + ' jam' : FOTO_MAX_AGE_MIN + ' menit';
    return { status: 'error', message: 'Foto harus baru diambil (maks ' + batas + ' sebelum upload). Ambil ulang foto dari kamera.' };
  }

  var base64 = fileData.replace(/^data:image\/\w+;base64,/, '');
  var blob   = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', itemKey + '.jpg');

  var root          = DriveApp.getFolderById(FOTO_ROOT_FOLDER_ID);
  var brandingFolder = getOrCreateFolder(root, WALL_BRANDING_FOLDER);
  var monthFolder     = getOrCreateFolder(brandingFolder, Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM MMMM'));
  var tokoFolder      = getOrCreateFolder(monthFolder, plantCode + ' ' + storeName);

  var existing = tokoFolder.getFilesByName(itemKey + '.jpg');
  while (existing.hasNext()) existing.next().setTrashed(true);

  var file = tokoFolder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return {
    status: 'success',
    url: 'https://drive.google.com/file/d/' + file.getId() + '/view',
    fileId: file.getId(),
    meta: { takenAt: meta.takenAt, device: meta.device || '', lat: meta.lat, lng: meta.lng,
            address: reverseGeocodeSafe(meta.lat, meta.lng) }
  };
}

// ── Simpan / update data Wall Branding toko untuk bulan berjalan ──
function saveWallBranding(payload) {
  var plantCode = (payload.plantCode || '').toUpperCase().trim();
  var storeName = (payload.storeName || plantCode).toString().trim();
  var items     = payload.items;
  if (!plantCode) return { status: 'error', message: 'Plant Code kosong' };
  if (!Array.isArray(items) || items.length === 0 || items.length > 60) return { status: 'error', message: 'Daftar item tidak valid' };

  var qtyActual = 0, qtyTarget = 0, kurang = 0, fotoCount = 0;
  var clean = items.map(function(it) {
    var target   = Math.max(1, parseInt(it.target, 10) || 1);
    var hasPhoto = !!(it.photoUrl && String(it.photoUrl).indexOf('https://drive.google.com/') === 0);
    var ok       = (Array.isArray(it.ok) ? it.ok : []).slice(0, target).map(function(v) { return !!v; });
    var qty      = hasPhoto ? Math.min(target, ok.filter(Boolean).length) : 0;
    qtyTarget += target; qtyActual += qty;
    if (qty < target) kurang++;
    if (hasPhoto) fotoCount++;
    var m = it.meta || null;
    return {
      key: String(it.key || '').slice(0, 60), name: String(it.name || '').slice(0, 80),
      target: target, types: Array.isArray(it.types) ? it.types.map(String).slice(0, 8) : [],
      ok: ok, qty: qty, lebar: String(it.lebar || '').slice(0, 20), tinggi: String(it.tinggi || '').slice(0, 20),
      photoUrl: hasPhoto ? String(it.photoUrl) : '', fileId: hasPhoto ? String(it.fileId || '') : '',
      meta: (hasPhoto && m) ? { takenAt: m.takenAt || '', device: m.device || '', lat: m.lat, lng: m.lng, address: m.address || '' } : null
    };
  });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getWallBrandingSheet(ss);
    var month = rakMonthNow();
    var now   = rakNowStr();

    var lastRow = sheet.getLastRow(), rowIdx = -1, firstSubmit = now;
    if (lastRow > 1) {
      var keys = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
      for (var i = 0; i < keys.length; i++) {
        if (rmdReadMonth(keys[i][0]) === month && String(keys[i][1]).trim().toUpperCase() === plantCode) {
          rowIdx = i + 2;
          firstSubmit = keys[i][3] ? keys[i][3].toString() : now;
          break;
        }
      }
    }
    var values = [month, plantCode, storeName, firstSubmit, now, qtyActual, qtyTarget, kurang, fotoCount, JSON.stringify(clean)];
    if (rowIdx === -1) rowIdx = lastRow + 1;
    sheet.getRange(rowIdx, 1, 1, WALL_BRANDING_HEADERS.length).setValues([values]);
    return { status: 'success', month: month, qtyActual: qtyActual, qtyTarget: qtyTarget, itemsKurang: kurang, fotoCount: fotoCount };
  } finally {
    lock.releaseLock();
  }
}

// ── Baca data Wall Branding. ?store=E027&month=2026-09 → 1 toko; tanpa store → semua toko di bulan itu ──
function getWallBranding(params) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(WALL_BRANDING_SHEET);
  var month = (params.month || '').toString().trim() || rakMonthNow();
  var store = (params.store || '').toString().trim().toUpperCase();
  if (!sheet || sheet.getLastRow() < 2) {
    return { status: 'success', month: month, availableMonths: [rakMonthNow()], lastByStore: {}, data: store ? null : [] };
  }

  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, WALL_BRANDING_HEADERS.length).getValues();
  var months = {}, lastByStore = {};
  months[rakMonthNow()] = true;
  rows.forEach(function(r) {
    var m = rmdReadMonth(r[0]); if (!m) return;
    months[m] = true;
    var pc = String(r[1]).trim().toUpperCase(), lu = rakStr(r[4]);
    if (pc && lu > (lastByStore[pc] || '')) lastByStore[pc] = lu;
  });
  var availableMonths = Object.keys(months).sort().reverse();

  var out = [];
  rows.forEach(function(r) {
    if (rmdReadMonth(r[0]) !== month) return;
    if (store && String(r[1]).trim().toUpperCase() !== store) return;
    var items = [];
    try { items = JSON.parse(r[9] || '[]'); } catch (e) {}
    out.push({
      month: month, plantCode: String(r[1]).trim(), storeName: r[2],
      firstSubmit: rakStr(r[3]), lastUpdated: rakStr(r[4]),
      qtyActual: r[5], qtyTarget: r[6], itemsKurang: r[7], fotoCount: r[8], items: items
    });
  });
  return { status: 'success', month: month, availableMonths: availableMonths, lastByStore: lastByStore, data: store ? (out[0] || null) : out };
}

// ── doPost ──
function doPost(e) {
  try {
    const body   = JSON.parse(e.postData.contents);
    const action = body.action || 'submit';

    if (action === 'uploadFoto')    return jsonOut(uploadFotoToDrive(body));
    if (action === 'saveFotoUrls')  return jsonOut(saveFotoUrls(body));
    if (action === 'uploadRakFoto') return jsonOut(uploadRakFoto(body));
    if (action === 'saveRakSamsung') return jsonOut(saveRakSamsung(body));
    if (action === 'uploadErafoneFoto') return jsonOut(uploadErafoneFoto(body));
    if (action === 'saveRakErafone')    return jsonOut(saveRakErafone(body));
    if (action === 'uploadWallBrandingFoto') return jsonOut(uploadWallBrandingFoto(body));
    if (action === 'saveWallBranding')       return jsonOut(saveWallBranding(body));
    if (action === 'addDevice')     return jsonOut(addDevice(body));
    if (action === 'editDevice')    return jsonOut(editDevice(body));
    if (action === 'returDevice')   return jsonOut(returDevice(body));
    if (action === 'deleteDevice')  return jsonOut(deleteDevice(body));

    // ── Auto Reminder (WhatsApp / Fonnte) ──
    if (action === 'saveFonnteToken')      return jsonOut(saveFonnteToken(body));
    if (action === 'saveReminderSettings') return jsonOut(saveReminderSettings(body));
    if (action === 'saveStoreLeaders')     return jsonOut(saveStoreLeaders(body));
    if (action === 'saveClosedStores')     return jsonOut(saveClosedStores(body));
    if (action === 'sendReminder')         return jsonOut(sendReminder(body));

    // Default: submit checklist
    const ss    = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) throw new Error('Sheet tidak ditemukan: ' + SHEET_NAME);

    const plantCode = (body['Plant Code'] || '').toString().trim().toUpperCase();
    if (!plantCode) throw new Error('Plant Code kosong');

    const formData = {};
    Object.keys(body).forEach(function(k) { formData[k] = [body[k] !== undefined ? body[k].toString() : '0']; });

    const result = updateMasterSheet(sheet, formData, plantCode);
    if (!result.success) throw new Error(result.reason);

    return jsonOut({ status: 'success', message: 'Data berhasil disimpan untuk ' + plantCode });

  } catch (err) {
    return jsonOut({ status: 'error', message: err.toString() });
  }
}

// ── doGet ──
function doGet(e) {
  try {
    const ss     = SpreadsheetApp.getActiveSpreadsheet();
    const params = (e && e.parameter) ? e.parameter : {};

    if (params.action === 'submit') {
      const sheet = ss.getSheetByName(SHEET_NAME);
      if (!sheet) throw new Error('Sheet tidak ditemukan: ' + SHEET_NAME);
      const plantCode = (params.store || '').toString().trim().toUpperCase();
      if (!plantCode) throw new Error('Plant Code kosong');
      const storeNameParam = (params.storeName || '').toString().trim();
      const skipKeys = ['action', 'store', 'storeName'];
      const formData = {};
      Object.keys(params).forEach(function(k) {
        if (skipKeys.indexOf(k) === -1) formData[k] = [params[k] !== undefined ? params[k].toString() : '0'];
      });
      const result = updateMasterSheet(sheet, formData, plantCode, storeNameParam);
      if (!result.success) return jsonOut({ status: 'error', message: result.reason || 'Gagal menyimpan data' });
      return jsonOut({ status: 'success', message: 'Data berhasil disimpan untuk ' + plantCode, storeName: result.storeName });
    }

    if (params.action === 'getInventory') return jsonOut(getInventory(params));
    if (params.action === 'getLog')       return jsonOut(getLog(params));
    if (params.action === 'getIssues')    return jsonOut(getIssues(ss, params));
    if (params.action === 'getRakSamsung') return jsonOut(getRakSamsung(params));
    if (params.action === 'getRakErafone') return jsonOut(getRakErafone(params));
    if (params.action === 'getWallBranding') return jsonOut(getWallBranding(params));

    // ── Auto Reminder (WhatsApp / Fonnte) ──
    if (params.action === 'getReminderData')     return jsonOut(getReminderData(params));
    if (params.action === 'getReminderSettings') return jsonOut(getReminderSettings());
    if (params.action === 'getReminderLog')      return jsonOut(getReminderLog(params));

    // Default: baca ERA-PLANOGRAM sheet
    const sheet   = ss.getSheetByName(SHEET_NAME);
    if (!sheet) throw new Error('Sheet tidak ditemukan: ' + SHEET_NAME);
    const allData = sheet.getDataRange().getValues();
    const headers = allData[0].map(function(h) { return h.toString().trim(); });
    const filterStore  = (params.store  || '').toUpperCase().trim();
    const filterStatus = (params.status || '').toLowerCase().trim();
    const filterMonth  = (params.month  || '').trim(); // e.g. "2026-06"

    // Kumpulkan semua baris jadi objek
    const allObjs = [];
    for (let i = 1; i < allData.length; i++) {
      const row = allData[i];
      if (!row[0]) continue;
      const obj = {};
      headers.forEach(function(h, idx) { obj[h] = row[idx]; });
      allObjs.push(obj);
    }

    // Helper: baca Submit_Month sebagai string yyyy-MM (handle Date object dari Sheets)
    function readMonth(val) {
      if (!val) return '';
      if (val instanceof Date) return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM');
      return val.toString().trim();
    }

    // Kumpulkan semua bulan yang tersedia (sorted desc)
    const monthSet = {};
    allObjs.forEach(function(o) {
      const m = readMonth(o['Submit_Month']);
      if (m) monthSet[m] = true;
    });
    const availableMonths = Object.keys(monthSet).sort().reverse(); // ["2026-07","2026-06",...]
    // Bulan kalender berjalan harus selalu ada di pilihan periode, walau belum ada
    // submission bulan ini — supaya dashboard default ke bulan berjalan, bukan ke
    // bulan terakhir yang kebetulan ada datanya.
    const thisMonth = rakMonthNow();
    if (availableMonths.indexOf(thisMonth) === -1) availableMonths.unshift(thisMonth);

    // Tentukan bulan yang dipakai: filterMonth, atau bulan terbaru MILIK toko ini
    // (kalau filter per-toko), atau bulan kalender berjalan (kalau tidak difilter).
    // Tidak boleh pakai bulan terbaru GLOBAL untuk toko spesifik — toko yang belum
    // submit bulan terbaru akan salah dianggap "tidak ditemukan".
    let activeMonth = filterMonth;
    if (!activeMonth) {
      if (filterStore) {
        const storeMonths = {};
        allObjs.forEach(function(o) {
          const pc = (o['Plant Code'] || '').toString().toUpperCase().trim();
          if (pc !== filterStore) return;
          const m = readMonth(o['Submit_Month']);
          if (m) storeMonths[m] = true;
        });
        const storeAvailableMonths = Object.keys(storeMonths).sort().reverse();
        activeMonth = storeAvailableMonths[0] || thisMonth;
      } else {
        activeMonth = thisMonth;
      }
    }

    // Filter per store: ambil baris bulan aktif (atau latest jika tidak ada Submit_Month)
    // Untuk backward compat: baris tanpa Submit_Month dianggap bulan pertama tersedia
    const storeMap = {};
    allObjs.forEach(function(obj) {
      const pc = (obj['Plant Code'] || '').toString().toUpperCase().trim();
      if (!pc) return;
      if (filterStore && pc !== filterStore) return;
      if (filterStatus && (obj['Status'] || '').toString().toLowerCase() !== filterStatus) return;
      const rowMonth = readMonth(obj['Submit_Month']);
      // Hanya ambil baris yang cocok bulan aktif, atau baris tanpa bulan (legacy) saat activeMonth adalah bulan pertama
      if (rowMonth === activeMonth || (rowMonth === '' && activeMonth === (availableMonths[availableMonths.length - 1] || activeMonth))) {
        storeMap[pc] = obj;
      }
    });

    // Kalau activeMonth adalah bulan TERBARU (periode yang sedang berjalan), toko yang belum
    // submit bulan ini tidak akan punya baris yang cocok di atas — jadi hilang dari daftar.
    // Supaya "Belum Submit Bulan Ini" tetap kelihatan di tabel, isi toko yang belum ada
    // pakai data submission terakhir mereka (bulan sebelumnya). Untuk bulan LAMA/histori
    // (bukan bulan terbaru) tidak dilakukan fallback ini, supaya snapshot historisnya akurat.
    if (!filterStore && activeMonth === availableMonths[0]) {
      const latestPerStore = {}; // pc -> { obj, month }
      allObjs.forEach(function(obj) {
        const pc = (obj['Plant Code'] || '').toString().toUpperCase().trim();
        if (!pc || storeMap[pc]) return;
        if (filterStatus && (obj['Status'] || '').toString().toLowerCase() !== filterStatus) return;
        const rowMonth = readMonth(obj['Submit_Month']);
        const existing = latestPerStore[pc];
        if (!existing || rowMonth > existing.month) latestPerStore[pc] = { obj: obj, month: rowMonth };
      });
      Object.keys(latestPerStore).forEach(function(pc) { storeMap[pc] = latestPerStore[pc].obj; });
    }

    // Query per-toko spesifik (mis. halaman Detail dibuka dengan &month=2026-07 dari link
    // dashboard) tapi toko itu belum punya baris di bulan tsb → jangan tampilkan "tidak
    // ditemukan", fallback ke data submission terakhir toko ini apa pun bulannya, dan
    // koreksi activeMonth di response supaya sesuai data yang benar-benar dikembalikan.
    if (filterStore && Object.keys(storeMap).length === 0) {
      let bestRow = null, bestMonth = '';
      allObjs.forEach(function(obj) {
        const pc = (obj['Plant Code'] || '').toString().toUpperCase().trim();
        if (pc !== filterStore) return;
        if (filterStatus && (obj['Status'] || '').toString().toLowerCase() !== filterStatus) return;
        const rowMonth = readMonth(obj['Submit_Month']);
        if (!bestRow || rowMonth > bestMonth) { bestRow = obj; bestMonth = rowMonth; }
      });
      if (bestRow) { storeMap[filterStore] = bestRow; activeMonth = bestMonth || activeMonth; }
    }

    const result = Object.values(storeMap);
    return jsonOut({
      status: 'success',
      count: result.length,
      lastUpdated: new Date().toISOString(),
      activeMonth: activeMonth,
      availableMonths: availableMonths,
      data: result
    });

  } catch (err) {
    return jsonOut({ status: 'error', message: err.toString() });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ── Backfill Submit_Month untuk data lama (jalankan SATU KALI) ──
function backfillSubmitMonth() {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) { Logger.log('Sheet tidak ditemukan'); return; }

  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var headerMap = {};
  headers.forEach(function(h, i) { if (h) headerMap[h.toString().toLowerCase().trim()] = i + 1; });

  // Tambah kolom Submit_Month jika belum ada
  if (!headerMap['submit_month']) {
    lastCol++;
    sheet.getRange(1, lastCol).setValue('Submit_Month');
    headerMap['submit_month'] = lastCol;
    Logger.log('Kolom Submit_Month ditambahkan di kolom ' + lastCol);
  }

  var smCol = headerMap['submit_month'];
  var lastRow = sheet.getLastRow();
  var smRange = sheet.getRange(2, smCol, lastRow - 1, 1).getValues();
  var updated = 0;

  for (var i = 0; i < smRange.length; i++) {
    if (!smRange[i][0] || smRange[i][0].toString().trim() === '') {
      sheet.getRange(i + 2, smCol).setValue('2026-06');
      updated++;
    }
  }
  Logger.log('Backfill selesai: ' + updated + ' baris diupdate ke 2026-06');
}

// ── PERBAIKAN DATA SATU KALI: pindahkan URL foto Juli yang kesasar ke baris Juni ──
// Bug lama di saveFotoUrls() menulis link foto submission bulan berjalan ke baris
// bulan LAMA milik toko yang sama (lihat fix di saveFotoUrls di atas). Jalankan fungsi
// ini SATU KALI dari editor untuk pindahkan foto yang sudah kesasar ke baris bulan
// yang benar. Aman dipakai berulang (idempotent) — hanya memindah kalau ketemu match.
function migrateMisplacedFoto() {
  var TARGET_MONTH  = '2026-07';                 // bulan yang fotonya kesasar
  var MONTH_FOLDER  = '2026-07 July';             // nama folder Drive utk bulan itu

  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) { Logger.log('Sheet tidak ditemukan'); return; }

  var lastCol = sheet.getLastColumn();
  var lastRow = sheet.getLastRow();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var headerMap = {};
  headers.forEach(function(h, i) { if (h) headerMap[h.toString().trim()] = i + 1; });
  var pcColIdx = headerMap['Plant Code'];
  var smColIdx = headerMap['Submit_Month'];
  if (!pcColIdx || !smColIdx) { Logger.log('Kolom Plant Code / Submit_Month tidak ditemukan'); return; }

  var fotoColIdx = [];
  headers.forEach(function(h, i) {
    var name = (h || '').toString().trim();
    if (/_Foto$/.test(name)) fotoColIdx.push({ name: name, col: i + 1 });
  });

  // Semua Plant Code unik di sheet ini (bukan daftar tetap) — supaya jalan utk semua toko
  var AFFECTED_CODES = (function() {
    var seen = {};
    var all = sheet.getRange(2, pcColIdx, sheet.getLastRow() - 1, 1).getValues();
    all.forEach(function(r) {
      var pc = (r[0] || '').toString().trim().toUpperCase();
      if (pc) seen[pc] = true;
    });
    return Object.keys(seen);
  })();

  // Ambil root folder foto bulan Juli, index semua subfolder toko SEKALI di awal (bukan per toko)
  var root = DriveApp.getFolderById(FOTO_ROOT_FOLDER_ID);
  var monthFolders = root.getFoldersByName(MONTH_FOLDER);
  if (!monthFolders.hasNext()) { Logger.log('Folder bulan ' + MONTH_FOLDER + ' tidak ditemukan di Drive'); return; }
  var monthFolder = monthFolders.next();

  var storeFolderByCode = {}; // "<PLANTCODE>" -> Folder
  var storeSubIter = monthFolder.getFolders();
  while (storeSubIter.hasNext()) {
    var sf = storeSubIter.next();
    var code = sf.getName().trim().split(' ')[0].toUpperCase();
    if (code && !storeFolderByCode[code]) storeFolderByCode[code] = sf;
  }

  var allRows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  AFFECTED_CODES.forEach(function(plantCode) {
    var storeFolder = storeFolderByCode[plantCode.toUpperCase()];
    if (!storeFolder) { Logger.log(plantCode + ': folder Juli tidak ditemukan, skip'); return; }

    var julyFileIds = {};
    var fIter = storeFolder.getFiles();
    while (fIter.hasNext()) julyFileIds[fIter.next().getId()] = true;

    // Cari baris Submit_Month == TARGET_MONTH (tujuan) dan baris lain milik plant code sama (sumber)
    var targetRow = -1;
    var sourceRows = [];
    for (var i = 0; i < allRows.length; i++) {
      var rowPc = (allRows[i][pcColIdx - 1] || '').toString().trim().toUpperCase();
      if (rowPc !== plantCode.toUpperCase()) continue;
      var smRaw = allRows[i][smColIdx - 1];
      var rowSm = smRaw instanceof Date
        ? Utilities.formatDate(smRaw, 'Asia/Jakarta', 'yyyy-MM')
        : (smRaw || '').toString().trim();
      if (rowSm === TARGET_MONTH) targetRow = i + 2;
      else sourceRows.push(i + 2);
    }
    if (targetRow === -1) { Logger.log(plantCode + ': baris ' + TARGET_MONTH + ' tidak ditemukan, skip'); return; }
    if (sourceRows.length === 0) { Logger.log(plantCode + ': tidak ada baris lain utk dicek, skip'); return; }

    var moved = 0;
    sourceRows.forEach(function(srcRow) {
      fotoColIdx.forEach(function(fc) {
        var srcVal = sheet.getRange(srcRow, fc.col).getValue();
        if (!srcVal) return;
        var m = srcVal.toString().match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (!m || !julyFileIds[m[1]]) return; // bukan file dari folder Juli toko ini
        var dstVal = sheet.getRange(targetRow, fc.col).getValue();
        if (dstVal) return; // jangan timpa kalau baris Juli sudah ada isinya
        sheet.getRange(targetRow, fc.col).setValue(srcVal);
        sheet.getRange(srcRow, fc.col).setValue('');
        moved++;
        Logger.log(plantCode + ': pindah ' + fc.name + ' dari baris ' + srcRow + ' ke baris ' + targetRow);
      });
    });
    Logger.log(plantCode + ': selesai, ' + moved + ' kolom foto dipindah ke baris ' + targetRow);
  });

  Logger.log('Migrasi selesai.');
}

// ── PERBAIKAN DATA SATU KALI: pindahkan JSON DeviceStatus (checklist per-device) yang kesasar ──
// Bug yang sama dengan migrateMisplacedFoto() di atas juga menimpa kolom "<Brand>_DeviceStatus"
// (dipakai untuk menandai status Display/Tidak Display/Rusak per unit device). Karena DeviceStatus
// bukan link Drive, kita tidak bisa cek "file asli"-nya — sebagai gantinya kita validasi dengan
// mencocokkan isi JSON (jumlah status "tidak"/"rusak"/total) terhadap angka agregat resmi bulan
// TARGET_MONTH (kolom <Brand>_TidakDisplay / <Brand>_Rusak / <Brand>) yang SUDAH benar (tidak
// terpengaruh bug ini). Kalau cocok persis baru dipindah; kalau tidak cocok, dibiarkan & dicatat
// di log untuk dicek manual (supaya tidak salah timpa data asli bulan lama).
function migrateMisplacedDeviceStatus() {
  var TARGET_MONTH   = '2026-07';

  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) { Logger.log('Sheet tidak ditemukan'); return; }

  var lastCol = sheet.getLastColumn();
  var lastRow = sheet.getLastRow();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var headerMap = {};
  headers.forEach(function(h, i) { if (h) headerMap[h.toString().trim()] = i + 1; });
  var pcColIdx = headerMap['Plant Code'];
  var smColIdx = headerMap['Submit_Month'];
  if (!pcColIdx || !smColIdx) { Logger.log('Kolom Plant Code / Submit_Month tidak ditemukan'); return; }

  var statusColIdx = [];
  headers.forEach(function(h, i) {
    var name = (h || '').toString().trim();
    var m = name.match(/^(.+)_DeviceStatus$/);
    if (m) statusColIdx.push({ name: name, brand: m[1], col: i + 1 });
  });

  var allRows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  // Semua Plant Code unik di sheet ini (bukan daftar tetap) — supaya jalan utk semua toko
  var AFFECTED_CODES = (function() {
    var seen = {};
    allRows.forEach(function(r) {
      var pc = (r[pcColIdx - 1] || '').toString().trim().toUpperCase();
      if (pc) seen[pc] = true;
    });
    return Object.keys(seen);
  })();

  function tally(jsonStr) {
    var obj;
    try { obj = JSON.parse(jsonStr); } catch (e) { return null; }
    var out = { total: 0, tidak: 0, rusak: 0, display: 0 };
    Object.keys(obj).forEach(function(k) {
      out.total++;
      var st = (obj[k] || '').toString().split('|')[0].trim().toLowerCase();
      if (st === 'tidak') out.tidak++;
      else if (st === 'rusak') out.rusak++;
      else out.display++;
    });
    return out;
  }

  AFFECTED_CODES.forEach(function(plantCode) {
    var targetRow = -1;
    var sourceRows = [];
    for (var i = 0; i < allRows.length; i++) {
      var rowPc = (allRows[i][pcColIdx - 1] || '').toString().trim().toUpperCase();
      if (rowPc !== plantCode.toUpperCase()) continue;
      var smRaw = allRows[i][smColIdx - 1];
      var rowSm = smRaw instanceof Date
        ? Utilities.formatDate(smRaw, 'Asia/Jakarta', 'yyyy-MM')
        : (smRaw || '').toString().trim();
      if (rowSm === TARGET_MONTH) targetRow = i + 2;
      else sourceRows.push(i + 2);
    }
    if (targetRow === -1) { Logger.log(plantCode + ': baris ' + TARGET_MONTH + ' tidak ditemukan, skip'); return; }
    if (sourceRows.length === 0) { Logger.log(plantCode + ': tidak ada baris lain utk dicek, skip'); return; }

    var moved = 0, skipped = 0;
    sourceRows.forEach(function(srcRow) {
      statusColIdx.forEach(function(sc) {
        var srcVal = sheet.getRange(srcRow, sc.col).getValue();
        if (!srcVal) return;
        var dstVal = sheet.getRange(targetRow, sc.col).getValue();
        if (dstVal) return; // baris target sudah terisi, jangan timpa

        var t = tally(srcVal.toString());
        if (!t) return; // bukan JSON valid, skip

        var brandColIdx    = headerMap[sc.brand];
        var tidakColIdx     = headerMap[sc.brand + '_TidakDisplay'];
        var rusakColIdx     = headerMap[sc.brand + '_Rusak'];
        var targetTotal     = brandColIdx ? Number(sheet.getRange(targetRow, brandColIdx).getValue()) || 0 : null;
        var targetTidak     = tidakColIdx ? Number(sheet.getRange(targetRow, tidakColIdx).getValue()) || 0 : null;
        var targetRusak     = rusakColIdx ? Number(sheet.getRange(targetRow, rusakColIdx).getValue()) || 0 : null;

        // Tidak/Rusak harus cocok PERSIS (itu yang menandakan JSON ini benar milik bulan target).
        // Total JSON boleh <= agregat target — selisihnya wajar kalau ada item baru ditambahkan
        // setelah checklist diisi (item baru dihitung "display" di agregat tapi belum ada di JSON).
        var cocok = (targetTidak === null || targetTidak === t.tidak) &&
                    (targetRusak === null || targetRusak === t.rusak) &&
                    (targetTotal === null || t.total <= targetTotal);

        if (!cocok) {
          skipped++;
          Logger.log(plantCode + ': ' + sc.name + ' TIDAK dipindah (tidak cocok dgn agregat ' + TARGET_MONTH +
            ' — JSON: total=' + t.total + ' tidak=' + t.tidak + ' rusak=' + t.rusak +
            ' | agregat: total=' + targetTotal + ' tidak=' + targetTidak + ' rusak=' + targetRusak + '). Cek manual.');
          return;
        }
        sheet.getRange(targetRow, sc.col).setValue(srcVal);
        sheet.getRange(srcRow, sc.col).setValue('');
        moved++;
        Logger.log(plantCode + ': pindah ' + sc.name + ' dari baris ' + srcRow + ' ke baris ' + targetRow);
      });
    });
    Logger.log(plantCode + ': selesai, ' + moved + ' kolom DeviceStatus dipindah, ' + skipped + ' dilewati (perlu cek manual) ke baris ' + targetRow);
  });

  Logger.log('Migrasi DeviceStatus selesai.');
}

// ── TEST MANUAL ──
function testDoGet() {
  const fakeE = { parameter: {} };
  const result = doGet(fakeE);
  Logger.log(result.getContent().substring(0, 500));
}

function testGetInventory() {
  const result = getInventory({ store: 'E281' });
  Logger.log(JSON.stringify(result).substring(0, 500));
}

function testGetLog() {
  const result = getLog({ store: 'E281', limit: '10' });
  Logger.log(JSON.stringify(result).substring(0, 500));
}

var BRAND_LDU_COLUMNS_GS = ["Apple", "Samsung", "Oppo", "Vivo", "Xiaomi", "Infinix", "Honor", "Realme", "Tecno", "Sharp", "IQOO", "Huawei", "Motorola", "Advan", "Apple Macbook", "Acer Laptop", "Asus Laptop", "HP Laptop", "Huawei Laptop", "Lenovo Laptop", "Others Laptop", "Samsung CE", "Xiaomi CE", "Infinix CE", "Toshiba CE", "LG CE", "Polytron CE", "Sharp CE", "TCL CE", "Sony CE", "Changhong CE", "Accesories C-Brand"];

var AGU2026_SEED = {
  'E027': { n: "ERAFONE DAAN MOGOT MALL", c: {"Apple": 14, "Samsung": 35, "Oppo": 20, "Vivo": 9, "Xiaomi": 25, "Infinix": 5, "Honor": 10, "Realme": 7, "IQOO": 4, "Huawei": 8, "Samsung CE": 1, "Xiaomi CE": 2, "Toshiba CE": 1, "Accesories C-Brand": 5} },
  'E028': { n: "ERAFONE MAL PURI INDAH", c: {"Apple": 12, "Samsung": 23, "Oppo": 18, "Vivo": 9, "Xiaomi": 12, "Honor": 5, "Realme": 6, "Sharp": 3, "IQOO": 4, "Huawei": 14, "Accesories C-Brand": 5} },
  'E029': { n: "ERAFONE PX PAVILION ST MORITS", c: {"Apple": 8, "Samsung": 28, "Oppo": 20, "Vivo": 10, "Xiaomi": 13, "Infinix": 5, "Honor": 8, "Realme": 5, "Tecno": 1, "IQOO": 2, "Huawei": 16, "Motorola": 5, "Samsung CE": 1, "Toshiba CE": 2, "Sharp CE": 1, "TCL CE": 3, "Accesories C-Brand": 6} },
  'E037': { n: "ERAFONE GAJAH MADA PLAZA", c: {"Apple": 6, "Samsung": 25, "Oppo": 11, "Vivo": 6, "Xiaomi": 13, "Honor": 1, "Realme": 3, "Tecno": 3, "Huawei": 6, "Samsung CE": 1, "Xiaomi CE": 4, "Polytron CE": 1, "TCL CE": 1, "Accesories C-Brand": 5} },
  'E038': { n: "ERAFONE MAL ATRIUM SENEN (ERAFONE MILLENIUM MALL)", c: {"Apple": 5, "Samsung": 17, "Oppo": 7, "Vivo": 5, "Xiaomi": 3, "Infinix": 3, "Honor": 6, "Realme": 3, "Tecno": 1, "IQOO": 2, "Huawei": 2, "Toshiba CE": 2, "Polytron CE": 1, "TCL CE": 1} },
  'E043': { n: "ERAFONE PLAZA BINTARO JAYA", c: {"Apple": 14, "Samsung": 27, "Oppo": 12, "Vivo": 8, "Xiaomi": 12, "Infinix": 7, "Honor": 15, "Realme": 7, "Tecno": 3, "IQOO": 2, "Huawei": 24, "Motorola": 4, "Accesories C-Brand": 1} },
  'E047': { n: "ERAFONE 1 ITC CEMPAKA MAS", c: {"Apple": 3, "Samsung": 13, "Oppo": 10, "Vivo": 4, "Xiaomi": 5, "Honor": 4, "Realme": 2, "Tecno": 3, "Accesories C-Brand": 3} },
  'E081': { n: "ERAFONE MALL OF SERANG", c: {"Apple": 5, "Samsung": 21, "Oppo": 13, "Vivo": 10, "Xiaomi": 17, "Infinix": 6, "Honor": 6, "Realme": 3, "Tecno": 4, "IQOO": 2, "Huawei": 3, "Samsung CE": 1, "Xiaomi CE": 2, "Toshiba CE": 1, "TCL CE": 1, "Accesories C-Brand": 1} },
  'E082': { n: "ERAFONE LIVING WORLD ALAM SUTERA", c: {"Apple": 13, "Samsung": 24, "Oppo": 15, "Vivo": 7, "Xiaomi": 15, "Infinix": 6, "Honor": 8, "Realme": 6, "Tecno": 3, "Sharp": 1, "IQOO": 2, "Huawei": 4, "Advan": 2, "Apple Macbook": 1, "Samsung CE": 1, "Toshiba CE": 2, "Sharp CE": 1, "TCL CE": 2, "Accesories C-Brand": 5} },
  'E084': { n: "ERAFONE 1 SUPERMALL KARAWACI", c: {"Apple": 25, "Samsung": 37, "Oppo": 24, "Vivo": 9, "Xiaomi": 23, "Infinix": 6, "Honor": 8, "Realme": 10, "Tecno": 6, "IQOO": 4, "Huawei": 27, "Motorola": 6, "Apple Macbook": 2, "Xiaomi CE": 4, "Toshiba CE": 1, "Accesories C-Brand": 13} },
  'E087': { n: "ERAFONE ITC BSD", c: {"Apple": 4, "Samsung": 16, "Oppo": 5, "Vivo": 8, "Xiaomi": 2, "IQOO": 1, "Accesories C-Brand": 2} },
  'E088': { n: "ERAFONE AEON MAL BSD CITY", c: {"Apple": 11, "Samsung": 36, "Oppo": 21, "Vivo": 13, "Xiaomi": 25, "Infinix": 8, "Honor": 8, "Realme": 4, "IQOO": 3, "Huawei": 26, "Xiaomi CE": 1, "Accesories C-Brand": 7} },
  'E096': { n: "ERAFONE 2 ITC ROXY MAS", c: {"Samsung": 12, "Oppo": 7, "Vivo": 7, "Xiaomi": 12, "Realme": 4, "Tecno": 2, "Accesories C-Brand": 1} },
  'E113': { n: "ERAFONE GRAND INDONESIA", c: {"Apple": 18, "Samsung": 30, "Oppo": 20, "Vivo": 10, "Xiaomi": 15, "Infinix": 5, "Honor": 6, "Sharp": 2, "IQOO": 3, "Huawei": 10, "Motorola": 6, "Advan": 2, "Samsung CE": 1, "Xiaomi CE": 2, "Toshiba CE": 1, "Accesories C-Brand": 20} },
  'E119': { n: "ERAFONE TANGERANG CITY MALL", c: {"Apple": 15, "Samsung": 29, "Oppo": 14, "Vivo": 8, "Xiaomi": 11, "Infinix": 6, "Honor": 6, "Realme": 5, "Tecno": 5, "Huawei": 3, "Samsung CE": 1, "Xiaomi CE": 1, "Infinix CE": 1, "Toshiba CE": 1, "Polytron CE": 1, "Sharp CE": 1, "TCL CE": 1, "Accesories C-Brand": 2} },
  'E137': { n: "ERAFONE GREEN PRAMUKA SQUARE", c: {"Apple": 9, "Samsung": 25, "Oppo": 18, "Vivo": 9, "Xiaomi": 17, "Infinix": 5, "Honor": 9, "Realme": 3, "Tecno": 2, "IQOO": 1, "Huawei": 17, "Samsung CE": 1, "Xiaomi CE": 2, "Toshiba CE": 1, "Polytron CE": 1, "Sharp CE": 1, "Accesories C-Brand": 3} },
  'E150': { n: "ERAFONE CILEGON CENTER MALL", c: {"Apple": 14, "Samsung": 31, "Oppo": 18, "Vivo": 8, "Xiaomi": 7, "Infinix": 7, "Honor": 9, "Realme": 3, "Tecno": 6, "IQOO": 3, "Huawei": 26, "Advan": 2, "Samsung CE": 1, "Xiaomi CE": 1, "Infinix CE": 1, "Toshiba CE": 1, "LG CE": 1, "TCL CE": 3, "Accesories C-Brand": 7} },
  'E158': { n: "ERAFONE MAL CIPUTRA JAKARTA", c: {"Apple": 4, "Samsung": 18, "Oppo": 10, "Vivo": 6, "Xiaomi": 7, "Infinix": 6, "Honor": 7, "Realme": 6, "Xiaomi CE": 1} },
  'E160': { n: "ERAFONE RUKO CEGER TANGERANG", c: {"Apple": 7, "Samsung": 18, "Oppo": 13, "Vivo": 8, "Xiaomi": 11, "Infinix": 6, "Honor": 6, "Realme": 6, "Tecno": 1, "Sharp": 1, "IQOO": 2, "Huawei": 7, "Sharp CE": 1, "Accesories C-Brand": 4} },
  'E164': { n: "ERAFONE MAL TAMAN ANGGREK", c: {"Apple": 13, "Samsung": 38, "Oppo": 30, "Vivo": 13, "Xiaomi": 21, "Infinix": 5, "Honor": 8, "Realme": 7, "Tecno": 1, "IQOO": 2, "Huawei": 30, "Motorola": 3, "Advan": 2, "Samsung CE": 1, "Accesories C-Brand": 24} },
  'E172': { n: "ERAFONE RUKO KEBON JERUK BINUS", c: {"Apple": 5, "Samsung": 27, "Oppo": 21, "Vivo": 9, "Xiaomi": 18, "Infinix": 4, "Honor": 7, "Realme": 7, "Tecno": 2, "IQOO": 2, "Huawei": 4, "Advan": 2, "Samsung CE": 1, "Xiaomi CE": 1, "Toshiba CE": 1, "Polytron CE": 3, "TCL CE": 1, "Changhong CE": 1, "Accesories C-Brand": 3} },
  'E191': { n: "ERAFONE RUKO SURYA KENCANA PAMULANG", c: {"Apple": 7, "Samsung": 17, "Oppo": 12, "Vivo": 10, "Xiaomi": 11, "Infinix": 6, "Honor": 6, "Realme": 6, "Tecno": 6, "IQOO": 2, "Huawei": 14, "Polytron CE": 1, "Accesories C-Brand": 4} },
  'E194': { n: "ERAFONE RUKO RANGKASBITUNG", c: {"Apple": 6, "Samsung": 25, "Oppo": 13, "Vivo": 7, "Xiaomi": 10, "Infinix": 6, "Honor": 7, "Realme": 6, "Tecno": 2, "IQOO": 2, "Huawei": 9, "Xiaomi CE": 1, "TCL CE": 1, "Accesories C-Brand": 3} },
  'E201': { n: "ERAFONE RUKO KRESEK BALARAJA", c: {"Apple": 5, "Samsung": 19, "Oppo": 9, "Vivo": 5, "Xiaomi": 12, "Infinix": 5, "Honor": 10, "Realme": 3, "Tecno": 5, "IQOO": 2, "Huawei": 3, "Xiaomi CE": 3, "Toshiba CE": 1, "TCL CE": 1, "Accesories C-Brand": 3} },
  'E209': { n: "ERAFONE RUKO AHMAD YANI SERANG", c: {"Apple": 16, "Samsung": 34, "Oppo": 22, "Vivo": 12, "Xiaomi": 12, "Infinix": 6, "Honor": 7, "Realme": 6, "Tecno": 8, "IQOO": 3, "Huawei": 17, "Motorola": 3, "Advan": 1, "Apple Macbook": 1, "Samsung CE": 1, "Xiaomi CE": 3, "Infinix CE": 1, "Polytron CE": 1, "TCL CE": 3, "Accesories C-Brand": 4} },
  'E215': { n: "ERAFONE GREEN SEDAYU MALL", c: {"Apple": 7, "Samsung": 26, "Oppo": 13, "Vivo": 9, "Xiaomi": 9, "Honor": 6, "Realme": 6, "IQOO": 2, "Huawei": 14, "Accesories C-Brand": 5} },
  'E216': { n: "ERAFONE SENAYAN PARK", c: {"Apple": 4, "Samsung": 22, "Oppo": 12, "Vivo": 6, "Xiaomi": 12, "Honor": 2, "Realme": 4, "Tecno": 4, "Huawei": 2, "Accesories C-Brand": 8} },
  'E221': { n: "ERAFONE MALL CITRARAYA TANGERANG", c: {"Apple": 10, "Samsung": 33, "Oppo": 17, "Vivo": 10, "Xiaomi": 24, "Infinix": 7, "Honor": 16, "Realme": 8, "Tecno": 7, "Sharp": 3, "IQOO": 4, "Huawei": 22, "Motorola": 2, "Advan": 4, "Samsung CE": 1, "Xiaomi CE": 4, "Infinix CE": 1, "Toshiba CE": 1, "LG CE": 2, "Polytron CE": 1, "TCL CE": 3, "Accesories C-Brand": 6} },
  'E231': { n: "ERAFONE RUKO COKROAMINOTO CILEDUG", c: {"Apple": 15, "Samsung": 25, "Oppo": 9, "Vivo": 9, "Xiaomi": 12, "Infinix": 5, "Honor": 7, "Realme": 7, "IQOO": 2, "Huawei": 9, "Motorola": 1, "Apple Macbook": 1, "Xiaomi CE": 3, "Accesories C-Brand": 1} },
  'E233': { n: "ERAFONE RUKO TAMAN SURYA JAKBA", c: {"Apple": 3, "Samsung": 24, "Oppo": 12, "Vivo": 7, "Xiaomi": 9, "Infinix": 7, "Honor": 7, "Realme": 6, "IQOO": 3, "Huawei": 11, "Xiaomi CE": 1, "LG CE": 1, "Polytron CE": 1, "TCL CE": 1, "Accesories C-Brand": 5} },
  'E253': { n: "ERAFONE RUKO CURUG TANGERANG", c: {"Apple": 5, "Samsung": 20, "Oppo": 11, "Vivo": 10, "Xiaomi": 7, "Infinix": 6, "Realme": 3, "Tecno": 3, "Xiaomi CE": 1, "Accesories C-Brand": 2} },
  'E281': { n: "ERAFONE 3.0 SENAYAN CITY", c: {"Apple": 18, "Samsung": 33, "Oppo": 23, "Vivo": 9, "Xiaomi": 11, "Infinix": 5, "Honor": 8, "Realme": 3, "Tecno": 4, "Sharp": 4, "IQOO": 4, "Huawei": 28, "Motorola": 7, "Accesories C-Brand": 41} },
  'E290': { n: "ERAFONE FRANCHISE RUKO PORIS", c: {"Apple": 6, "Samsung": 25, "Oppo": 10, "Vivo": 9, "Xiaomi": 12, "Infinix": 5, "Honor": 8, "Realme": 3, "Xiaomi CE": 2, "Accesories C-Brand": 5} },
  'E308': { n: "ERAFONE RUKO MAYOR SAFEI SERANG", c: {"Apple": 5, "Samsung": 22, "Oppo": 12, "Vivo": 8, "Xiaomi": 22, "Infinix": 4, "Honor": 5, "Realme": 13, "Tecno": 6, "Xiaomi CE": 2, "Toshiba CE": 1, "Accesories C-Brand": 1} },
  'E312': { n: "ERAFONE KRESEK KOSAMBI", c: {"Apple": 5, "Samsung": 20, "Oppo": 7, "Vivo": 8, "Xiaomi": 7, "Infinix": 5, "Honor": 1, "Realme": 5, "IQOO": 1, "Accesories C-Brand": 5} },
  'E320': { n: "ERAFONE RUKO PANDEGLANG BANTEN", c: {"Apple": 5, "Samsung": 14, "Oppo": 10, "Vivo": 7, "Xiaomi": 16, "Infinix": 3, "Honor": 5, "Realme": 4, "Tecno": 1, "Xiaomi CE": 3, "Accesories C-Brand": 5} },
  'E321': { n: "ERAFONE RUKO SUDIMARA CIPUTAT", c: {"Apple": 5, "Samsung": 16, "Oppo": 13, "Vivo": 7, "Xiaomi": 19, "Infinix": 6, "Honor": 7, "Realme": 2, "IQOO": 2, "Huawei": 7, "Motorola": 3, "Advan": 1, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E322': { n: "ERAFONE RUKO MERUYA", c: {"Apple": 5, "Samsung": 16, "Oppo": 11, "Vivo": 8, "Xiaomi": 18, "Infinix": 7, "Realme": 4, "IQOO": 2, "Xiaomi CE": 2, "Accesories C-Brand": 4} },
  'E369': { n: "ERAFONE FRANCHISE RUKO BOROBUDUR RAYA", c: {"Apple": 5, "Samsung": 13, "Oppo": 6, "Vivo": 7, "Xiaomi": 11, "Infinix": 7, "Honor": 2, "Realme": 2, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E370': { n: "ERAFONE FRANCHISE RUKO BERINGIN KARAWACI", c: {"Apple": 5, "Samsung": 14, "Oppo": 7, "Vivo": 9, "Xiaomi": 16, "Infinix": 5, "Realme": 4, "Xiaomi CE": 4, "Toshiba CE": 1, "Accesories C-Brand": 4} },
  'E381': { n: "ERAFONE RUKO PETA BARAT JAKBAR", c: {"Apple": 4, "Samsung": 18, "Oppo": 11, "Vivo": 11, "Xiaomi": 18, "Infinix": 1, "Honor": 8, "Realme": 3, "Tecno": 5, "IQOO": 2, "Xiaomi CE": 4, "Toshiba CE": 1, "TCL CE": 1, "Accesories C-Brand": 3} },
  'E391': { n: "ERAFONE RUKO WR SUPRATMAN CIPUTAT", c: {"Apple": 5, "Samsung": 15, "Oppo": 9, "Vivo": 5, "Xiaomi": 14, "Infinix": 6, "Honor": 5, "Realme": 1, "Tecno": 1, "Xiaomi CE": 2, "Accesories C-Brand": 4} },
  'E396': { n: "ERAFONE ANDMORE RUKO ITC ROXY MAS", c: {"Apple": 8, "Samsung": 22, "Oppo": 18, "Vivo": 9, "Xiaomi": 28, "Infinix": 7, "Honor": 12, "Realme": 6, "Tecno": 8, "IQOO": 3, "Huawei": 18, "Motorola": 1, "Advan": 2, "Apple Macbook": 1, "Xiaomi CE": 4, "Infinix CE": 1, "Toshiba CE": 3, "TCL CE": 7, "Accesories C-Brand": 23} },
  'E408': { n: "ERAFONE FRANCHISE RUKO SUMUR BATU", c: {"Apple": 5, "Samsung": 18, "Oppo": 8, "Vivo": 7, "Xiaomi": 17, "Infinix": 5, "Honor": 7, "Realme": 6, "IQOO": 1, "Huawei": 6, "Xiaomi CE": 1, "Accesories C-Brand": 3} },
  'E413': { n: "ERAFONE RUKO GOLDEN GREEN KEDOYA", c: {"Apple": 5, "Samsung": 14, "Oppo": 8, "Vivo": 7, "Xiaomi": 14, "Infinix": 5, "Honor": 8, "Realme": 7, "IQOO": 2, "Xiaomi CE": 1, "Accesories C-Brand": 4} },
  'E414': { n: "ERAFONE RUKO PERCETAKAN NEGARA", c: {"Apple": 9, "Samsung": 16, "Oppo": 12, "Vivo": 8, "Xiaomi": 17, "Infinix": 6, "Honor": 8, "Realme": 6, "Tecno": 1, "IQOO": 1, "Huawei": 11, "Samsung CE": 1, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E422': { n: "ERAFONE RUKO M TOHA TANGERANG", c: {"Apple": 9, "Samsung": 22, "Oppo": 15, "Vivo": 10, "Xiaomi": 26, "Infinix": 3, "Realme": 3, "Xiaomi CE": 4, "Toshiba CE": 2, "LG CE": 1, "Accesories C-Brand": 3} },
  'E453': { n: "ERAFONE RUKO DURI KOSAMBI", c: {"Apple": 4, "Samsung": 12, "Oppo": 11, "Vivo": 7, "Xiaomi": 10, "Infinix": 5, "Honor": 8, "Realme": 7, "IQOO": 2, "Motorola": 3, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E465': { n: "ERAFONE RUKO KEBAYORAN LAMA", c: {"Apple": 5, "Samsung": 16, "Oppo": 12, "Vivo": 7, "Xiaomi": 12, "Honor": 5, "Realme": 5, "Tecno": 3, "IQOO": 2, "Xiaomi CE": 2, "Accesories C-Brand": 2} },
  'E484': { n: "ERAFONE SERPONG PARADISE WALK", c: {"Apple": 11, "Samsung": 31, "Oppo": 11, "Vivo": 10, "Xiaomi": 14, "Honor": 5, "Huawei": 14, "Xiaomi CE": 1, "Accesories C-Brand": 1} },
  'E499': { n: "ERAFONE LABUAN PANDEGLANG", c: {"Apple": 5, "Samsung": 13, "Oppo": 6, "Vivo": 9, "Xiaomi": 10, "Infinix": 4, "Xiaomi CE": 1, "Accesories C-Brand": 3} },
  'E508': { n: "ERAFONE JEMBATAN LIMA", c: {"Apple": 5, "Samsung": 13, "Oppo": 11, "Vivo": 8, "Xiaomi": 22, "Honor": 8, "Huawei": 5, "Xiaomi CE": 1, "Accesories C-Brand": 4} },
  'E514': { n: "ERAFONE FRANCHISE RUKO MERUYA SELATAN", c: {"Apple": 5, "Samsung": 14, "Oppo": 11, "Vivo": 7, "Xiaomi": 7, "Honor": 6, "Xiaomi CE": 2, "Accesories C-Brand": 1} },
  'E544': { n: "ERAFONE RUKO MULTIBRAND CILEGON", c: {"Apple": 7, "Samsung": 20, "Oppo": 11, "Vivo": 14, "Xiaomi": 14, "Honor": 6, "Realme": 1, "Tecno": 1, "Huawei": 12, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E582': { n: "ERAFONE MB SRENGSENG", c: {"Apple": 5, "Samsung": 20, "Oppo": 10, "Vivo": 8, "Xiaomi": 18, "Honor": 8, "Realme": 3, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E586': { n: "ERAFONE RUKO GRAHA RAYA", c: {"Apple": 5, "Samsung": 17, "Oppo": 11, "Vivo": 7, "Xiaomi": 12, "Honor": 4, "Xiaomi CE": 1, "Accesories C-Brand": 4} },
  'E589': { n: "ERAFONE RUKO PANIMBANG PANDEGLANG", c: {"Apple": 5, "Samsung": 7, "Oppo": 6, "Vivo": 8, "Xiaomi": 10, "Huawei": 2, "Xiaomi CE": 2, "Accesories C-Brand": 4} },
  'E593': { n: "ERAFONE MANGGA BESAR", c: {"Apple": 5, "Samsung": 25, "Oppo": 14, "Vivo": 9, "Xiaomi": 17, "Honor": 6, "Realme": 6, "IQOO": 2, "Huawei": 11, "Samsung CE": 1, "Xiaomi CE": 1, "Accesories C-Brand": 1} },
  'E612': { n: "ERAFONE RUKO JOMBANG TANGSEL", c: {"Apple": 5, "Samsung": 14, "Oppo": 10, "Vivo": 5, "Xiaomi": 13, "Infinix": 1, "Honor": 7, "Realme": 1, "Tecno": 1, "Huawei": 2, "Xiaomi CE": 1, "Accesories C-Brand": 3} },
  'E616': { n: "ERAFONE MERUYA ILIR", c: {"Apple": 5, "Samsung": 10, "Oppo": 8, "Vivo": 7, "Xiaomi": 7, "Honor": 4, "Realme": 1, "IQOO": 2, "Xiaomi CE": 2, "Toshiba CE": 1, "LG CE": 2, "TCL CE": 2, "Accesories C-Brand": 4} },
  'E620': { n: "ERAFONE 2.5 PAJAJARAN PAMULANG", c: {"Apple": 5, "Samsung": 13, "Oppo": 8, "Vivo": 6, "Xiaomi": 8, "Honor": 6, "Tecno": 7, "Sharp": 1, "Xiaomi CE": 3, "Toshiba CE": 1, "Polytron CE": 1, "TCL CE": 1, "Accesories C-Brand": 3} },
  'E627': { n: "ERAFONE RUKO CISOKA", c: {"Apple": 11, "Samsung": 16, "Oppo": 8, "Vivo": 6, "Xiaomi": 10, "Realme": 3, "IQOO": 2, "Xiaomi CE": 3, "Toshiba CE": 1, "Polytron CE": 1, "TCL CE": 1, "Accesories C-Brand": 4} },
  'E646': { n: "ERAFONE BATU CEPER", c: {"Apple": 10, "Samsung": 14, "Oppo": 10, "Vivo": 10, "Xiaomi": 21, "Infinix": 3, "Honor": 4, "Realme": 2, "Tecno": 1, "Huawei": 3, "Xiaomi CE": 2, "Toshiba CE": 2, "TCL CE": 1, "Accesories C-Brand": 4} },
  'E663': { n: "ERAFONE RUKO GARUDA KEMAYORAN", c: {"Apple": 5, "Samsung": 13, "Oppo": 6, "Vivo": 6, "Xiaomi": 9, "Honor": 6, "Realme": 6, "Xiaomi CE": 1, "Accesories C-Brand": 3} },
  'E678': { n: "ERAFONE MULTIBRAND BENDUNGAN HILIR", c: {"Apple": 5, "Samsung": 17, "Oppo": 8, "Vivo": 8, "Xiaomi": 13, "Honor": 6, "Realme": 4, "Tecno": 7, "IQOO": 2, "Xiaomi CE": 1, "Accesories C-Brand": 3} },
  'E679': { n: "ERAFONE MULTIBRAND JOGLO RAYA", c: {"Apple": 11, "Samsung": 16, "Oppo": 7, "Vivo": 8, "Xiaomi": 10, "Infinix": 4, "Honor": 4, "IQOO": 2, "Huawei": 8, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E684': { n: "ERAFONE RUKO SANGIANG TANGERANG", c: {"Apple": 6, "Samsung": 20, "Oppo": 11, "Vivo": 8, "Xiaomi": 19, "Infinix": 7, "Honor": 8, "Realme": 3, "Tecno": 3, "Huawei": 2, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E685': { n: "ERAFONE MB PONDOK BETUNG", c: {"Apple": 5, "Samsung": 16, "Oppo": 11, "Vivo": 8, "Xiaomi": 18, "Honor": 6, "Tecno": 5, "Xiaomi CE": 3, "Toshiba CE": 1, "Accesories C-Brand": 3} },
  'E696': { n: "ERAFONE MB RASUNA SAID", c: {"Apple": 5, "Samsung": 14, "Oppo": 10, "Vivo": 7, "Xiaomi": 16, "Honor": 2, "Realme": 2, "Tecno": 3, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E704': { n: "ERAFONE RUKO DEWANTARA CIPUTAT", c: {"Apple": 5, "Samsung": 15, "Oppo": 11, "Vivo": 8, "Xiaomi": 6, "Infinix": 7, "Honor": 4, "Realme": 3, "IQOO": 2, "Xiaomi CE": 2, "Accesories C-Brand": 1} },
  'E732': { n: "ERAFONE RUKO SABANG", c: {"Apple": 5, "Samsung": 20, "Oppo": 10, "Vivo": 6, "Xiaomi": 14, "Honor": 7, "Realme": 3, "Tecno": 3, "Huawei": 8, "Xiaomi CE": 2, "Polytron CE": 1, "TCL CE": 1, "Accesories C-Brand": 6} },
  'E744': { n: "ERAFONE RUKO RAJEG TANGERANG", c: {"Apple": 5, "Samsung": 11, "Oppo": 10, "Vivo": 6, "Xiaomi": 8, "Tecno": 4, "Xiaomi CE": 1, "Accesories C-Brand": 3} },
  'E777': { n: "ERAFONE MB CIHUNI PAGEDANGAN (ERAFONE CIHUNI GADING SERPONG)", c: {"Apple": 5, "Samsung": 22, "Oppo": 6, "Vivo": 5, "Xiaomi": 7, "Accesories C-Brand": 1} },
  'E787': { n: "ERAFONE MB TIGARAKSA", c: {"Apple": 5, "Samsung": 13, "Oppo": 11, "Vivo": 7, "Xiaomi": 12, "Honor": 5, "Realme": 3, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E812': { n: "ERAFONE RUKO KUTABUMI", c: {"Apple": 4, "Samsung": 15, "Oppo": 10, "Vivo": 5, "Xiaomi": 9, "Realme": 3, "Xiaomi CE": 1, "Accesories C-Brand": 1} },
  'E813': { n: "ERAFONE MULTIBRAND SERPONG GARDEN CISAUK", c: {"Apple": 4, "Samsung": 13, "Oppo": 10, "Vivo": 4, "Xiaomi": 12, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E821': { n: "ERAFONE MB ANYER", c: {"Apple": 5, "Samsung": 19, "Oppo": 12, "Vivo": 7, "Xiaomi": 21, "Honor": 6, "Realme": 4, "Tecno": 5, "Xiaomi CE": 2, "Accesories C-Brand": 4} },
  'E822': { n: "ERAFONE MB KRAGILAN", c: {"Apple": 11, "Samsung": 14, "Oppo": 10, "Vivo": 9, "Xiaomi": 15, "Honor": 5, "Realme": 4, "Tecno": 2, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E833': { n: "ERAFONE RANGKASBITUNG 2", c: {"Apple": 5, "Samsung": 22, "Oppo": 9, "Vivo": 9, "Xiaomi": 11, "Realme": 4, "IQOO": 2, "Xiaomi CE": 1} },
  'E834': { n: "ERAFONE KEDAUNG TANGSEL", c: {"Apple": 5, "Samsung": 17, "Oppo": 11, "Vivo": 8, "Xiaomi": 9, "Honor": 8, "Realme": 3, "IQOO": 2, "Xiaomi CE": 2, "Accesories C-Brand": 3} },
  'E848': { n: "ERAFONE PASAR KEMIS", c: {"Apple": 5, "Samsung": 12, "Oppo": 6, "Vivo": 5, "Xiaomi": 9, "Realme": 1, "Xiaomi CE": 1, "Accesories C-Brand": 3} },
  'E873': { n: "ERAFONE MB LEGOK", c: {"Apple": 4, "Samsung": 14, "Oppo": 10, "Vivo": 6, "Xiaomi": 14, "Infinix": 4, "Honor": 1, "Realme": 1, "Tecno": 1, "IQOO": 2, "Xiaomi CE": 1, "Accesories C-Brand": 3} },
  'E874': { n: "ERAFONE MULTIBRAND DASANA INDAH", c: {"Apple": 5, "Samsung": 12, "Oppo": 6, "Vivo": 4, "Xiaomi": 12, "Realme": 1, "Accesories C-Brand": 3} },
  'E875': { n: "ERAFONE MB POS PENGUMBEN", c: {"Apple": 11, "Samsung": 21, "Oppo": 11, "Vivo": 8, "Xiaomi": 20, "Honor": 7, "Realme": 3, "IQOO": 2, "Huawei": 2, "Xiaomi CE": 1, "Accesories C-Brand": 4} },
  'E879': { n: "ERAFONE MB CIPARE", c: {"Apple": 11, "Samsung": 22, "Oppo": 10, "Vivo": 7, "Xiaomi": 21, "Honor": 6, "Realme": 4, "Samsung CE": 1, "Xiaomi CE": 3, "Accesories C-Brand": 5} },
  'E898': { n: "ERAFONE MB SAMANHUDI", c: {"Apple": 5, "Samsung": 14, "Oppo": 12, "Vivo": 7, "Xiaomi": 10, "Infinix": 5, "Honor": 4, "Realme": 8, "IQOO": 2, "Xiaomi CE": 2, "Toshiba CE": 1, "LG CE": 1, "Changhong CE": 1, "Accesories C-Brand": 5} },
  'E923': { n: "ERAFONE MB JALAN PANJANG", c: {"Apple": 5, "Samsung": 14, "Oppo": 6, "Vivo": 6, "Xiaomi": 12, "Realme": 2, "Xiaomi CE": 2, "Accesories C-Brand": 5} },
  'E941': { n: "ERAFONE MB RAYA SERPONG", c: {"Apple": 5, "Samsung": 12, "Oppo": 8, "Vivo": 6, "Xiaomi": 7, "Honor": 4, "Realme": 3, "Xiaomi CE": 3, "Accesories C-Brand": 4} },
  'E942': { n: "ERAFONE KEMBANGAN UTARA", c: {"Apple": 5, "Samsung": 12, "Oppo": 10, "Vivo": 7, "Xiaomi": 12, "Honor": 5, "Realme": 3, "Tecno": 2, "IQOO": 2, "Xiaomi CE": 3, "Toshiba CE": 1, "TCL CE": 2, "Changhong CE": 1, "Accesories C-Brand": 4} },
  'E943': { n: "ERAFONE MB TAMAN RATU", c: {"Apple": 6, "Samsung": 20, "Oppo": 9, "Vivo": 5, "Xiaomi": 10, "Honor": 6, "Realme": 3, "Huawei": 2, "Toshiba CE": 2, "TCL CE": 1, "Accesories C-Brand": 4} },
  'E960': { n: "ERAFONE MB MENCENG RAYA", c: {"Apple": 4, "Samsung": 11, "Oppo": 6, "Vivo": 8, "Xiaomi": 10, "Honor": 5, "Realme": 4, "Tecno": 5, "Samsung CE": 1, "Xiaomi CE": 5, "LG CE": 1, "Accesories C-Brand": 3} },
  'E986': { n: "ERAFONE MB JEMBATAN BESI", c: {"Apple": 6, "Samsung": 11, "Oppo": 6, "Vivo": 7, "Xiaomi": 12, "Realme": 3, "Tecno": 4, "Sharp": 1, "Xiaomi CE": 3, "Toshiba CE": 1, "TCL CE": 1, "Accesories C-Brand": 5} },
  'E991': { n: "ERAFONE 2.5 KEMANGGISAN UTAMA RAYA", c: {"Apple": 5, "Samsung": 13, "Oppo": 10, "Vivo": 5, "Xiaomi": 5, "Honor": 6, "Realme": 2, "Tecno": 2, "Xiaomi CE": 2, "Polytron CE": 3, "TCL CE": 1, "Accesories C-Brand": 4} },
  'E992': { n: "ERAFONE 2.5 KAPUK CENGKARENG", c: {"Apple": 5, "Samsung": 22, "Oppo": 10, "Vivo": 12, "Xiaomi": 14, "Honor": 7, "Realme": 3, "IQOO": 3, "Xiaomi CE": 3, "Accesories C-Brand": 4} },
  'F003': { n: "ERAFONE CILEDUG 2.5 RAYA", c: {"Apple": 8, "Samsung": 17, "Oppo": 7, "Vivo": 4, "Xiaomi": 9, "Infinix": 3, "Honor": 6, "Realme": 4, "Tecno": 1, "IQOO": 2, "Xiaomi CE": 2, "Toshiba CE": 1, "TCL CE": 1, "Accesories C-Brand": 1} },
  'F022': { n: "ERAFONE 2.5 PAMULANG", c: {"Apple": 11, "Samsung": 21, "Oppo": 10, "Vivo": 11, "Xiaomi": 14, "Honor": 6, "Realme": 5, "Tecno": 4, "IQOO": 2, "Toshiba CE": 1, "LG CE": 1, "Polytron CE": 3, "Sharp CE": 1, "TCL CE": 3, "Accesories C-Brand": 4} },
  'F058': { n: "ERAFONE 2.5 TELAGA BESTARI", c: {"Apple": 5, "Samsung": 17, "Oppo": 6, "Vivo": 6, "Xiaomi": 10, "Realme": 3, "Tecno": 2, "Sharp": 1, "Xiaomi CE": 1, "Toshiba CE": 1, "Sharp CE": 2, "TCL CE": 1, "Accesories C-Brand": 3} },
  'F066': { n: "ERAFONE 2.5 SEPATAN", c: {"Apple": 5, "Samsung": 12, "Oppo": 9, "Vivo": 6, "Xiaomi": 6, "Infinix": 3, "Honor": 5, "Realme": 5, "Tecno": 3, "Xiaomi CE": 2, "Infinix CE": 1, "Toshiba CE": 1, "TCL CE": 1, "Accesories C-Brand": 4} },
  'F073': { n: "ERAFONE 2.5 AGORA MALL", c: {"Apple": 11, "Samsung": 20, "Oppo": 11, "Vivo": 8, "Xiaomi": 14, "Infinix": 3, "Honor": 6, "Realme": 3, "Tecno": 3, "Huawei": 4, "Xiaomi CE": 2, "Toshiba CE": 3, "Polytron CE": 2, "Accesories C-Brand": 8} },
  'F077': { n: "ERAFONE BINTARO EXCHANGE II", c: {"Apple": 13, "Samsung": 34, "Oppo": 20, "Vivo": 9, "Xiaomi": 19, "Infinix": 7, "Honor": 12, "Realme": 7, "Tecno": 7, "IQOO": 4, "Huawei": 41, "Motorola": 4, "Advan": 2, "Samsung CE": 1, "Toshiba CE": 2, "Polytron CE": 3, "Sharp CE": 1, "TCL CE": 2, "Accesories C-Brand": 16} },
  'F079': { n: "ERAFONE 2.5 GRAND BATAVIA", c: {"Apple": 5, "Samsung": 10, "Oppo": 8, "Vivo": 7, "Xiaomi": 16, "Infinix": 4, "Realme": 3, "Tecno": 4, "IQOO": 1, "Xiaomi CE": 2, "Infinix CE": 1, "Polytron CE": 2, "Accesories C-Brand": 4} },
  'F080': { n: "ERAFONE K-MALL MENARA JAKARTA", c: {"Apple": 3, "Samsung": 21, "Oppo": 8, "Vivo": 6, "Xiaomi": 6, "Infinix": 4, "Realme": 8, "Tecno": 4, "Huawei": 8, "Toshiba CE": 1, "LG CE": 1, "Polytron CE": 1, "TCL CE": 1, "Accesories C-Brand": 5} },
  'F134': { n: "ERAFONE 2.5 MAL CIPUTRA JAKARTA", c: {"Apple": 5, "Samsung": 21, "Oppo": 14, "Vivo": 8, "Xiaomi": 13, "Infinix": 6, "Honor": 6, "Realme": 5, "Tecno": 5, "Huawei": 12, "Motorola": 4, "Xiaomi CE": 1, "Toshiba CE": 1, "LG CE": 1, "TCL CE": 1, "Accesories C-Brand": 9} },
  'G258': { n: "LOTTEMART GREEN PRAMUKA CITY", c: {"Samsung": 3, "Oppo": 6, "Vivo": 6} },
  'M013': { n: "MEGASTORE SUPERMAL KARAWACI", c: {"Apple": 33, "Samsung": 45, "Oppo": 32, "Vivo": 8, "Xiaomi": 35, "Infinix": 6, "Honor": 13, "Realme": 4, "Tecno": 6, "Sharp": 3, "IQOO": 3, "Huawei": 35, "Motorola": 4, "Advan": 5, "Apple Macbook": 2, "Toshiba CE": 1, "Polytron CE": 1, "Sharp CE": 1, "TCL CE": 1, "Sony CE": 1, "Accesories C-Brand": 38} },
  'M014': { n: "MEGASTORE BINTARO X-CHANGE", c: {"Apple": 27, "Samsung": 37, "Oppo": 27, "Vivo": 9, "Xiaomi": 29, "Infinix": 6, "Honor": 10, "Realme": 8, "Tecno": 7, "IQOO": 4, "Huawei": 39, "Motorola": 4, "Advan": 2, "Apple Macbook": 6, "Samsung CE": 4, "Xiaomi CE": 5, "Toshiba CE": 1, "LG CE": 1, "Polytron CE": 1, "TCL CE": 3, "Accesories C-Brand": 45} },
  'M019': { n: "MEGASTORE SUMMARECON MAL SERPONG", c: {"Apple": 25, "Samsung": 45, "Oppo": 30, "Vivo": 16, "Xiaomi": 31, "Infinix": 6, "Honor": 15, "Realme": 9, "Tecno": 7, "Sharp": 4, "IQOO": 5, "Huawei": 38, "Motorola": 7, "Advan": 2, "Apple Macbook": 5, "Samsung CE": 1, "Xiaomi CE": 1, "Accesories C-Brand": 60} },
  'M021': { n: "MEGASTORE RUKO CILEDUG", c: {"Apple": 22, "Samsung": 47, "Oppo": 26, "Vivo": 11, "Xiaomi": 35, "Infinix": 6, "Honor": 9, "Realme": 8, "Tecno": 5, "IQOO": 3, "Huawei": 31, "Motorola": 1, "Advan": 4, "Apple Macbook": 2, "Samsung CE": 3, "Xiaomi CE": 5, "Toshiba CE": 3, "LG CE": 2, "Polytron CE": 2, "Sharp CE": 1, "TCL CE": 5, "Changhong CE": 1, "Accesories C-Brand": 23} },
  'M027': { n: "ERAFONE AND MORE CIPUTAT", c: {"Apple": 8, "Samsung": 23, "Oppo": 14, "Vivo": 8, "Xiaomi": 31, "Infinix": 4, "Honor": 7, "Realme": 5, "Tecno": 4, "Huawei": 10, "Samsung CE": 1, "Xiaomi CE": 7, "Toshiba CE": 2, "LG CE": 5, "Polytron CE": 1, "Sharp CE": 1, "TCL CE": 3, "Changhong CE": 1, "Accesories C-Brand": 20} },
  'M048': { n: "MEGASTORE RUKO CIKUPA", c: {"Apple": 10, "Samsung": 25, "Oppo": 14, "Vivo": 8, "Xiaomi": 16, "Infinix": 4, "Honor": 3, "Realme": 5, "Tecno": 2, "Huawei": 3, "Samsung CE": 1, "Xiaomi CE": 5, "Polytron CE": 2, "TCL CE": 1, "Accesories C-Brand": 4} },
  'M061': { n: "MEGASTORE RUKO JATIUWUNG", c: {"Apple": 8, "Samsung": 22, "Oppo": 18, "Vivo": 7, "Xiaomi": 31, "Infinix": 4, "Honor": 8, "Realme": 4, "IQOO": 2, "Huawei": 2, "Samsung CE": 1, "Xiaomi CE": 7, "Toshiba CE": 2, "Sharp CE": 1, "TCL CE": 3, "Changhong CE": 1, "Accesories C-Brand": 7} },
  'M068': { n: "ERAFONE AND MORE KAMAL RAYA", c: {"Apple": 15, "Samsung": 23, "Oppo": 14, "Vivo": 11, "Xiaomi": 33, "Infinix": 10, "Honor": 12, "Realme": 7, "Tecno": 9, "IQOO": 2, "Huawei": 11, "Samsung CE": 1, "Xiaomi CE": 7, "Infinix CE": 1, "Toshiba CE": 3, "Polytron CE": 1, "TCL CE": 5, "Changhong CE": 1, "Accesories C-Brand": 12} },
  'M091': { n: "MEGASTORE CENTRAL PARK 3.0", c: {"Apple": 27, "Samsung": 38, "Oppo": 35, "Vivo": 16, "Xiaomi": 32, "Infinix": 8, "Honor": 8, "Realme": 11, "Tecno": 5, "Sharp": 3, "IQOO": 3, "Huawei": 42, "Motorola": 5, "Advan": 2, "Apple Macbook": 7, "Xiaomi CE": 1, "Sony CE": 1, "Accesories C-Brand": 94} },
  'M093': { n: "MEGASTORE RUKO CIPONDOH TANGERANG", c: {"Apple": 7, "Samsung": 20, "Oppo": 11, "Vivo": 6, "Xiaomi": 16, "Infinix": 6, "Honor": 12, "Realme": 7, "IQOO": 1, "Huawei": 3, "Xiaomi CE": 1, "Accesories C-Brand": 5} },
  'M104': { n: "MEGASTORE RUKO REMPOA CIPUTAT", c: {"Apple": 4, "Samsung": 19, "Oppo": 8, "Vivo": 5, "Xiaomi": 17, "Infinix": 5, "Honor": 8, "Realme": 4, "Tecno": 3, "IQOO": 1, "Huawei": 4, "Motorola": 1, "Xiaomi CE": 5, "Toshiba CE": 1, "Accesories C-Brand": 3} },
  'M163': { n: "ERAFONE AND MORE SERPONG", c: {"Apple": 8, "Samsung": 27, "Oppo": 9, "Vivo": 5, "Xiaomi": 37, "Apple Macbook": 2, "Samsung CE": 1, "Xiaomi CE": 6, "Toshiba CE": 3, "LG CE": 10, "Polytron CE": 4, "Sharp CE": 2, "TCL CE": 6, "Sony CE": 3, "Changhong CE": 1, "Accesories C-Brand": 25} },
  'M167': { n: "ERAFONE AND MORE TELUK NAGA", c: {"Apple": 22, "Samsung": 17, "Oppo": 18, "Vivo": 9, "Xiaomi": 38, "Infinix": 7, "Honor": 10, "Realme": 6, "Tecno": 4, "IQOO": 2, "Huawei": 6, "Apple Macbook": 1, "Samsung CE": 1, "Xiaomi CE": 6, "Toshiba CE": 4, "LG CE": 2, "Polytron CE": 2, "Sharp CE": 1, "TCL CE": 5, "Changhong CE": 1, "Accesories C-Brand": 12} },
  'M176': { n: "ENM KISAMAUN", c: {"Apple": 8, "Samsung": 23, "Oppo": 22, "Vivo": 9, "Xiaomi": 30, "Infinix": 4, "Honor": 9, "Realme": 4, "Tecno": 4, "IQOO": 2, "Huawei": 4, "Samsung CE": 1, "Xiaomi CE": 8, "Toshiba CE": 2, "Polytron CE": 1, "TCL CE": 2, "Changhong CE": 1, "Accesories C-Brand": 10} },
  'M212': { n: "ERAFONE AND MORE RAWASARI", c: {"Apple": 18, "Samsung": 19, "Oppo": 35, "Vivo": 9, "Xiaomi": 31, "Infinix": 5, "Honor": 10, "Realme": 8, "Tecno": 4, "Huawei": 15, "Xiaomi CE": 8, "Toshiba CE": 3, "Polytron CE": 1, "TCL CE": 4, "Changhong CE": 1, "Accesories C-Brand": 9} },
  'M219': { n: "ERAFONE AND MORE PURI INDAH MALL", c: {"Apple": 6, "Samsung": 41, "Oppo": 21, "Vivo": 8, "Xiaomi": 37, "Infinix": 6, "Honor": 10, "Realme": 4, "Tecno": 4, "IQOO": 3, "Huawei": 12, "Advan": 2, "Samsung CE": 1, "Xiaomi CE": 5, "Toshiba CE": 3, "TCL CE": 4, "Sony CE": 1, "Changhong CE": 1, "Accesories C-Brand": 43} },
  'M222': { n: "ERAFONE AND MORE EASTVARA MALL", c: {"Apple": 14, "Samsung": 30, "Oppo": 12, "Vivo": 12, "Xiaomi": 22, "Infinix": 4, "Honor": 7, "Tecno": 5, "Huawei": 5, "Advan": 2, "Xiaomi CE": 9, "Toshiba CE": 4, "Polytron CE": 2, "TCL CE": 4, "Sony CE": 1, "Accesories C-Brand": 24} },
  'Q022': { n: "XLC MAL PURI INDAH", c: {"Apple": 4, "Samsung": 18, "Oppo": 9, "Vivo": 8} }
};

// ── SEED PERIODE AGUSTUS 2026 (jalankan SATU KALI dari editor) ───────────────
// Bikin baris Submit_Month = "2026-08" untuk 122 toko, diisi angka LDU hasil export SAP
// "LDU All Region 5 Week 32 Senin 03 Aug 26.xlsx" (18.161 unit / 247 toko; yang dipakai
// hanya 122 toko yang sudah ada di sheet).
//
// Yang TIDAK diisi: Status & Last Submit — sengaja dikosongkan supaya toko tetap tampil
// "Belum Submit" di dashboard dan compliance Agustus tetap terukur. Saat toko submit
// checklist, updateMasterSheet() akan menemukan baris Agustus ini dan mengisinya.
//
// Aman dijalankan berulang (idempotent):
//   - toko yang barisnya belum ada       → baris baru di-append
//   - toko yang barisnya ada & Status kosong → angka LDU-nya di-refresh
//   - toko yang SUDAH submit Agustus     → dilewati, datanya tidak ditimpa
function seedAgustus2026() {
  var MONTH = '2026-08';

  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet tidak ditemukan: ' + SHEET_NAME);

  var lastCol = sheet.getLastColumn();
  var lastRow = sheet.getLastRow();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var hIdx = {};   // nama kolom -> index 0-based
  headers.forEach(function(h, i) { if (h) hIdx[h.toString().trim()] = i; });

  ['Plant Code', 'Store Name', 'Submit_Month'].forEach(function(c) {
    if (hIdx[c] === undefined) throw new Error('Kolom wajib tidak ada di sheet: ' + c);
  });

  function readMonth(v) {
    if (!v) return '';
    if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Jakarta', 'yyyy-MM');
    return v.toString().trim();
  }

  var all = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];

  // Petakan baris existing: baris bulan target, dan baris manapun (buat ambil Store Name/Region)
  var rowOfMonth = {};   // plantCode -> nomor baris sheet
  var anyRow     = {};   // plantCode -> array isi baris
  all.forEach(function(row, i) {
    var pc = (row[hIdx['Plant Code']] || '').toString().trim().toUpperCase();
    if (!pc) return;
    if (!anyRow[pc]) anyRow[pc] = row;
    if (readMonth(row[hIdx['Submit_Month']]) === MONTH) rowOfMonth[pc] = i + 2;
  });

  var appended = 0, refreshed = 0, skipped = 0;
  var newRows = [];

  Object.keys(AGU2026_SEED).forEach(function(pc) {
    var seed   = AGU2026_SEED[pc];
    var counts = seed.c || {};

    // ── Baris Agustus sudah ada ──
    if (rowOfMonth[pc]) {
      var rowNum = rowOfMonth[pc];
      var cur    = all[rowNum - 2];
      var status = (hIdx['Status'] !== undefined ? cur[hIdx['Status']] : '').toString().trim();
      if (status) { skipped++; return; }          // toko sudah submit — jangan ditimpa
      BRAND_LDU_COLUMNS_GS.forEach(function(c) {
        if (hIdx[c] !== undefined) cur[hIdx[c]] = counts[c] || 0;
      });
      cur[hIdx['Submit_Month']] = MONTH;
      sheet.getRange(rowNum, 1, 1, lastCol).setValues([cur]);
      refreshed++;
      return;
    }

    // ── Baris baru ──
    var arr = [];
    for (var i = 0; i < lastCol; i++) arr.push('');
    var src = anyRow[pc];
    arr[hIdx['Plant Code']] = pc;
    arr[hIdx['Store Name']] = src ? src[hIdx['Store Name']] : (seed.n || pc);
    if (hIdx['Region'] !== undefined && src) arr[hIdx['Region']] = src[hIdx['Region']];
    BRAND_LDU_COLUMNS_GS.forEach(function(c) {
      if (hIdx[c] !== undefined) arr[hIdx[c]] = counts[c] || 0;
    });
    arr[hIdx['Submit_Month']] = MONTH;
    newRows.push(arr);
    appended++;
  });

  if (newRows.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, lastCol).setValues(newRows);
  }

  var msg = 'Seed ' + MONTH + ' selesai — ' + appended + ' baris baru, ' +
            refreshed + ' baris di-refresh, ' + skipped + ' dilewati (sudah submit).';
  Logger.log(msg);
  return msg;
}

// ============================================================
// AUTO REMINDER — WhatsApp via Fonnte
// ============================================================
// Kirim reminder ke Store Leader toko yang BELUM submit checklist LDU periode
// berjalan. Level eskalasi ditentukan dari jumlah reminder yang sudah TERKIRIM
// ke toko itu pada periode ini (kirim ke-1..2 = Lv.1 Gentle, ke-3..4 = Lv.2
// Urgent, ke-5+ = Lv.3 Escalate).
//
// Sheet baru (dibuat otomatis di spreadsheet yang sama):
//   STORE_LEADER     plant_code | store_name | store_leader | phone | city | region | updated_at
//   CLOSED_STORE     plant_code | store_name | uploaded_at
//   REMINDER_LOG     timestamp | period | plant_code | store_name | brand_toko | city | level | phone | message | fonnte_status | fonnte_detail
//   REMINDER_CONFIG  key | value   (template_l1/2/3, campaign_name, master_ss_id, master_sheet_name, master_header_row)
//
// Token Fonnte TIDAK disimpan di sheet — disimpan di Script Properties (key FONNTE_TOKEN).
// ------------------------------------------------------------

// Link form Store Leader untuk Rak Aksesoris Samsung (dipakai di template pesan default)
const RAK_SUBMIT_URL = 'https://era-planogram.netlify.app/rak-samsung';

// Link form submit LDU & Wallbay (Step 3 = Foto) untuk template reminder "belum upload foto"
const LDU_SUBMIT_URL = 'https://era-planogram.netlify.app/submit';

const RMD_LEADER_SHEET = 'STORE_LEADER';
const RMD_CLOSED_SHEET = 'CLOSED_STORE';
const RMD_LOG_SHEET    = 'REMINDER_LOG';
const RMD_CONFIG_SHEET = 'REMINDER_CONFIG';

const RMD_LEADER_HEADERS = ['plant_code','store_name','store_leader','phone','city','region','updated_at'];
const RMD_CLOSED_HEADERS = ['plant_code','store_name','uploaded_at'];
const RMD_LOG_HEADERS    = ['timestamp','period','plant_code','store_name','brand_toko','city','level','phone','message','fonnte_status','fonnte_detail'];

const FONNTE_ENDPOINT = 'https://api.fonnte.com/send';

function rmdDefaultConfig() {
  return {
    template_l1:
      'Halo {store_leader} — {nama_toko} ({kode_toko})\n\n' +
      'Reminder dari Tim VMD: checklist LDU/Planogram periode {periode} belum di-submit. ' +
      'Mohon dilengkapi lewat aplikasi ERA-PLANOGRAM ya. Terima kasih 🙏',
    template_l2:
      '*URGENT — {nama_toko} ({kode_toko})*\n\n' +
      'Store Anda *BELUM* submit checklist LDU/Planogram periode {periode}. ' +
      'Mohon segera submit hari ini via ERA-PLANOGRAM. Abaikan pesan ini jika sudah submit.',
    template_l3:
      '*ESCALATION NOTICE*\n' +
      'Store *{nama_toko}* ({kode_toko}) — {city}\n\n' +
      'Checklist LDU/Planogram periode {periode} masih BELUM submit setelah beberapa kali reminder. ' +
      'Isu ini dieskalasi ke Area Manager. Mohon submit segera.',
    campaign_name: 'Compliance LDU',
    foto_campaign_name: 'Foto LDU & Wallbay',
    foto_template_l1:
      'Halo {store_leader} — {nama_toko} ({kode_toko})\n\n' +
      'Reminder dari Tim VMD: checklist LDU periode {periode} sudah masuk 👍 tetapi *Foto LDU & Wallbay belum diupload*.\n\n' +
      'Mohon lengkapi lewat link berikut: buka, masukkan Plant Code, centang minimal 1 device, lalu upload foto di *Step 3 – Foto LDU & Wallbay* dan kirim.\n' + LDU_SUBMIT_URL + '\n\n' +
      'Foto diambil langsung dari kamera dan GPS aktif. Terima kasih 🙏',
    foto_template_l2:
      '*URGENT — {nama_toko} ({kode_toko})*\n\n' +
      'Store Anda *BELUM* upload Foto LDU & Wallbay periode {periode}. Mohon segera lengkapi hari ini:\n' + LDU_SUBMIT_URL + '\n\n' +
      'Abaikan pesan ini jika sudah upload.',
    foto_template_l3:
      '*ESCALATION NOTICE*\n' +
      'Store *{nama_toko}* ({kode_toko}) — {city}\n\n' +
      'Foto LDU & Wallbay periode {periode} masih BELUM diupload setelah beberapa kali reminder. ' +
      'Isu ini dieskalasi ke Area Manager. Mohon upload segera:\n' + LDU_SUBMIT_URL,
    rak_campaign_name: 'Rak Aksesoris Samsung',
    rak_template_l1:
      'Halo {store_leader} — {nama_toko} ({kode_toko})\n\n' +
      'Reminder dari Tim VMD: *Update Qty Display Acc & Foto Rak Aksesoris Samsung* periode {periode} belum di-submit.\n\n' +
      'Mohon dilengkapi lewat link berikut ya:\n' + RAK_SUBMIT_URL + '\n\n' +
      'Foto mode potret (3:4) langsung dari kamera dan GPS aktif. Terima kasih 🙏',
    rak_template_l2:
      '*URGENT — {nama_toko} ({kode_toko})*\n\n' +
      'Store Anda *BELUM* submit Update Qty Display Acc & Foto Rak Aksesoris Samsung periode {periode}. ' +
      'Mohon segera submit hari ini:\n' + RAK_SUBMIT_URL + '\n\nAbaikan pesan ini jika sudah submit.',
    rak_template_l3:
      '*ESCALATION NOTICE*\n' +
      'Store *{nama_toko}* ({kode_toko}) — {city}\n\n' +
      'Update Qty Display Acc & Foto Rak Aksesoris Samsung periode {periode} masih BELUM submit setelah beberapa kali reminder. ' +
      'Isu ini dieskalasi ke Area Manager. Mohon submit segera:\n' + RAK_SUBMIT_URL,
    master_ss_id: '',
    master_sheet_name: '',
    master_header_row: ''
  };
}

// ── Helpers umum ──
function rmdToken()      { return (PropertiesService.getScriptProperties().getProperty('FONNTE_TOKEN') || '').trim(); }
function rmdHasToken()   { return rmdToken().length > 0; }
function rmdTokenTail()  { var t = rmdToken(); return t ? t.slice(-4) : ''; }
function rmdPeriod()     { return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM'); }
function rmdNow()        { return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm'); }

// Baca nilai Submit_Month → "yyyy-MM". Sel Date di Sheet diserialisasi jadi ISO UTC
// string saat lewat JSON (mis. "2026-07-31T17:00:00.000Z" = Agustus di Asia/Jakarta),
// jadi string ISO pun harus diparse sebagai tanggal — bukan dibandingkan apa adanya.
function rmdReadMonth(v) {
  if (!v && v !== 0) return '';
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Jakarta', 'yyyy-MM');
  var s = v.toString().trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  var d = new Date(s);
  if (!isNaN(d.getTime())) return Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM');
  return s;
}

function rmdLevelFromCount(n) {
  n = parseInt(n, 10) || 0;
  return n < 2 ? 1 : (n < 4 ? 2 : 3);
}

// Plant code Erajaya: 1-2 huruf + 2-5 digit (E027, M013, Q248, S137). Menyaring baris
// header yang keder ("PLANT CODE") & serial tanggal Excel ("46249") dari file upload.
function rmdLooksLikePlantCode(s) {
  return /^[A-Za-z]{1,2}\d{2,5}$/.test((s || '').toString().trim());
}

function rmdLevelLabel(level) {
  return level === 1 ? 'Level 1 (Gentle)' : level === 2 ? 'Level 2 (Urgent)' : 'Level 3 (Escalate)';
}

// Normalisasi nomor HP Indonesia → format 62xxxxxxxxxx (dipakai Fonnte)
function rmdNormalizePhone(raw) {
  var s = (raw || '').toString().replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (!s) return '';
  if (s.indexOf('62') === 0) { /* sudah benar */ }
  else if (s.indexOf('0') === 0) s = '62' + s.slice(1);
  else if (s.indexOf('8') === 0) s = '62' + s;
  else return '';
  if (s.length < 10 || s.length > 15) return '';
  return s;
}

function rmdRenderTemplate(tpl, ctx) {
  return (tpl || '').toString().replace(/\{(\w+)\}/g, function(m, k) {
    return (ctx[k] !== undefined && ctx[k] !== null && ctx[k] !== '') ? ctx[k].toString() : m;
  });
}

// Port dari CONFIG.detectBrandToko() di assets/js/config.js
function detectBrandTokoGS(storeName) {
  var n = (storeName || '').toString().toUpperCase();
  if (n.indexOf('ERAFONE') >= 0) return 'Erafone';
  if (n.indexOf('IBOX') >= 0 || n.indexOf('I-BOX') >= 0) return 'iBox';
  if (n.indexOf('SAMSUNG') >= 0 || n.indexOf('SES') === 0 || n.indexOf('SPS') === 0) return 'Samsung Store';
  if (n.indexOf('XIAOMI') >= 0) return 'Xiaomi Store';
  if (n.indexOf('HUAWEI') >= 0) return 'Huawei Store';
  if (n.indexOf('HONOR') >= 0) return 'Honor Store';
  if (n.indexOf('MEGASTORE') >= 0) return 'Megastore';
  return 'Lainnya';
}

// Baca sheet key/value REMINDER_CONFIG → object (diisi default utk key yang kosong)
function rmdGetConfig(ss) {
  var sheet = getOrCreateSheetWithHeaders(ss, RMD_CONFIG_SHEET, ['key', 'value']);
  var cfg = rmdDefaultConfig();
  var last = sheet.getLastRow();
  if (last > 1) {
    var vals = sheet.getRange(2, 1, last - 1, 2).getValues();
    vals.forEach(function(r) {
      var k = (r[0] || '').toString().trim();
      if (k) cfg[k] = (r[1] !== null && r[1] !== undefined) ? r[1].toString() : '';
    });
  }
  return cfg;
}

function rmdUpsertConfig(ss, pairs) {
  var sheet = getOrCreateSheetWithHeaders(ss, RMD_CONFIG_SHEET, ['key', 'value']);
  var last = sheet.getLastRow();
  var rowOf = {};
  if (last > 1) {
    var keys = sheet.getRange(2, 1, last - 1, 1).getValues();
    keys.forEach(function(r, i) { var k = (r[0] || '').toString().trim(); if (k) rowOf[k] = i + 2; });
  }
  Object.keys(pairs).forEach(function(k) {
    var v = pairs[k] !== undefined && pairs[k] !== null ? pairs[k].toString() : '';
    if (rowOf[k]) {
      sheet.getRange(rowOf[k], 2).setValue(v);
    } else {
      sheet.appendRow([k, v]);
      rowOf[k] = sheet.getLastRow();
    }
  });
}

// Baca sheet biasa (header baris 1) → array of objects
function rmdReadObjects(ss, name, headers) {
  var sheet = getOrCreateSheetWithHeaders(ss, name, headers);
  var last = sheet.getLastRow();
  var width = sheet.getLastColumn();
  if (last < 2) return [];
  var head = sheet.getRange(1, 1, 1, width).getValues()[0].map(function(h) { return h.toString().trim(); });
  var rows = sheet.getRange(2, 1, last - 1, width).getValues();
  return rows.filter(function(r) { return r.join('') !== ''; }).map(function(r) {
    var o = {};
    head.forEach(function(h, i) { o[h] = r[i]; });
    return o;
  });
}

function rmdLeaderMap(ss) {
  var m = {};
  rmdReadObjects(ss, RMD_LEADER_SHEET, RMD_LEADER_HEADERS).forEach(function(o) {
    var pc = (o.plant_code || '').toString().toUpperCase().trim();
    if (!pc) return;
    m[pc] = {
      storeName:   (o.store_name || '').toString().trim(),
      storeLeader: (o.store_leader || '').toString().trim(),
      phone:       (o.phone || '').toString().trim(),
      city:        (o.city || '').toString().trim(),
      region:      (o.region || '').toString().trim()
    };
  });
  return m;
}

function rmdClosedSet(ss) {
  var s = {};
  rmdReadObjects(ss, RMD_CLOSED_SHEET, RMD_CLOSED_HEADERS).forEach(function(o) {
    var pc = (o.plant_code || '').toString().toUpperCase().trim();
    if (pc) s[pc] = true;
  });
  return s;
}

// plant_code → jumlah reminder 'sent' pada periode tsb
function rmdSentCounts(ss, period) {
  var sheet = getOrCreateSheetWithHeaders(ss, RMD_LOG_SHEET, RMD_LOG_HEADERS);
  var last = sheet.getLastRow();
  var m = {};
  if (last < 2) return m;
  var vals = sheet.getRange(2, 1, last - 1, RMD_LOG_HEADERS.length).getValues();
  vals.forEach(function(r) {
    // Sheet mengubah teks "2026-09" di kolom period menjadi tanggal → baca sebagai bulan (Asia/Jakarta),
    // kalau tidak hitungan reminder LDU selalu 0 dan level tidak pernah naik. Kunci teks ("rak-samsung:…") tetap apa adanya.
    var per = (r[1] instanceof Date) ? rmdReadMonth(r[1]) : (r[1] || '').toString().trim();
    if (per !== period) return;                                    // period
    if ((r[9] || '').toString().trim().toLowerCase() !== 'sent') return; // fonnte_status
    var pc = (r[2] || '').toString().toUpperCase().trim();
    if (pc) m[pc] = (m[pc] || 0) + 1;
  });
  return m;
}

// Ambil {activeMonth, submitted:{pc:true}, rows:[...]} dari doGet default (pakai ulang
// semua penanganan edge-case periode aktif yang sudah teruji di doGet).
function rmdSubmittedSet() {
  var out = doGet({ parameter: {} });
  var json = JSON.parse(out.getContent());
  var am = json.activeMonth || rmdPeriod();
  var submitted = {};
  (json.data || []).forEach(function(r) {
    if ((r['Status'] || '').toString().trim() === 'Submitted' && rmdReadMonth(r['Submit_Month']) === am) {
      submitted[(r['Plant Code'] || '').toString().toUpperCase().trim()] = true;
    }
  });
  return { activeMonth: am, submitted: submitted, rows: json.data || [] };
}

// Daftar SEMUA toko (universe). Pakai Master Toko eksternal bila dikonfigurasi,
// selain itu pakai baris master lokal dari doGet.
function rmdStoreUniverse(ss, cfg, localRows) {
  var ssId = (cfg.master_ss_id || '').toString().trim();
  if (ssId) {
    var xss = SpreadsheetApp.openById(ssId);
    var name = (cfg.master_sheet_name || '').toString().trim();
    var sh = name ? xss.getSheetByName(name) : xss.getSheets()[0];
    if (!sh) throw new Error('Sheet "' + name + '" tidak ada di Master Toko');
    var hr = parseInt(cfg.master_header_row || '1', 10) || 1;
    var last = sh.getLastRow(), width = sh.getLastColumn();
    if (last <= hr) return [];
    var head = sh.getRange(hr, 1, 1, width).getValues()[0].map(function(h) { return h.toString().trim().toLowerCase(); });
    var rows = sh.getRange(hr + 1, 1, last - hr, width).getValues();
    var idx = function(cands) { for (var i = 0; i < head.length; i++) if (cands.indexOf(head[i]) >= 0) return i; return -1; };
    var iPc = idx(['plant code', 'plant_code', 'plantcode', 'kode toko', 'kode_toko', 'kode']);
    var iNm = idx(['store name', 'nama toko', 'store_name', 'nama_toko', 'nama']);
    var iCt = idx(['city', 'kota']);
    var iRg = idx(['region', 'regional', 'regional area']);
    if (iPc < 0) throw new Error('Kolom "Plant Code" tidak ditemukan di Master Toko (header row ' + hr + ')');
    var seen = {}, arr = [];
    rows.forEach(function(r) {
      var pc = (r[iPc] || '').toString().toUpperCase().trim();
      if (!pc || seen[pc]) return;
      seen[pc] = true;
      arr.push({
        plantCode: pc,
        storeName: iNm >= 0 ? (r[iNm] || pc).toString().trim() : pc,
        city:      iCt >= 0 ? (r[iCt] || '').toString().trim() : '',
        region:    iRg >= 0 ? (r[iRg] || '').toString().trim() : ''
      });
    });
    return arr;
  }
  // fallback lokal
  var out = [], seen2 = {};
  (localRows || []).forEach(function(r) {
    var pc = (r['Plant Code'] || '').toString().toUpperCase().trim();
    if (!pc || seen2[pc]) return;
    seen2[pc] = true;
    out.push({
      plantCode: pc,
      storeName: (r['Store Name'] || pc).toString().trim(),
      city:      (r['City'] || '').toString().trim(),
      region:    (r['Region'] || '').toString().trim()
    });
  });
  return out;
}

// ── GET: data untuk halaman Auto Reminder ──
function getReminderData(params) {
  if ((params.campaign || '') === 'rak_samsung') return getRakReminderData(params);
  if ((params.campaign || '') === 'foto_ldu')    return getFotoReminderData(params);
  var ss  = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = rmdGetConfig(ss);
  var sub = rmdSubmittedSet();
  var universe = rmdStoreUniverse(ss, cfg, sub.rows);
  var closed   = rmdClosedSet(ss);
  var leaders  = rmdLeaderMap(ss);
  var counts   = rmdSentCounts(ss, sub.activeMonth);

  var fCity  = (params.city  || '').toString().trim().toLowerCase();
  var fBrand = (params.brand || '').toString().trim().toLowerCase();

  var data = [];
  var pendingCount = 0, submittedCount = 0;
  universe.forEach(function(s) {
    var pc = s.plantCode;
    if (closed[pc]) return;          // toko tutup — sembunyikan total

    var ld = leaders[pc] || {};
    var storeName = ld.storeName || s.storeName || pc;
    var city = ld.city || s.city || '';
    var brandToko = detectBrandTokoGS(storeName);
    if (fCity  && city.toLowerCase() !== fCity)   return;
    if (fBrand && brandToko.toLowerCase() !== fBrand) return;

    var isSubmitted = !!sub.submitted[pc];
    if (isSubmitted) submittedCount++; else pendingCount++;

    var phone = rmdNormalizePhone(ld.phone || '');
    var cnt = counts[pc] || 0;
    data.push({
      plantCode: pc,
      storeName: storeName,
      brandToko: brandToko,
      city: city,
      region: ld.region || s.region || '',
      storeLeader: ld.storeLeader || '',
      phone: phone,
      phoneOk: !!phone,
      submitted: isSubmitted,
      reminderCount: cnt,
      level: rmdLevelFromCount(cnt)
    });
  });

  // Belum submit dulu (level tertinggi di atas), lalu yang sudah submit.
  data.sort(function(a, b) {
    if (a.submitted !== b.submitted) return a.submitted ? 1 : -1;
    return (b.level - a.level) || (a.plantCode < b.plantCode ? -1 : 1);
  });

  return {
    status: 'success',
    activeMonth: sub.activeMonth,
    campaignName: cfg.campaign_name,
    hasToken: rmdHasToken(),
    templates: { l1: cfg.template_l1, l2: cfg.template_l2, l3: cfg.template_l3 },
    count: data.length,
    pendingCount: pendingCount,
    submittedCount: submittedCount,
    data: data
  };
}

// ── GET: isi halaman Settings ──
function getReminderSettings() {
  var ss  = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = rmdGetConfig(ss);
  var leaders = rmdReadObjects(ss, RMD_LEADER_SHEET, RMD_LEADER_HEADERS);
  var closed  = rmdReadObjects(ss, RMD_CLOSED_SHEET, RMD_CLOSED_HEADERS);
  return {
    status: 'success',
    templates: { l1: cfg.template_l1, l2: cfg.template_l2, l3: cfg.template_l3 },
    campaignName: cfg.campaign_name,
    rak: { campaignName: cfg.rak_campaign_name, templates: { l1: cfg.rak_template_l1, l2: cfg.rak_template_l2, l3: cfg.rak_template_l3 } },
    foto: { campaignName: cfg.foto_campaign_name, templates: { l1: cfg.foto_template_l1, l2: cfg.foto_template_l2, l3: cfg.foto_template_l3 } },
    master: { ssId: cfg.master_ss_id, sheetName: cfg.master_sheet_name, headerRow: cfg.master_header_row },
    hasToken: rmdHasToken(),
    tokenTail: rmdTokenTail(),
    storeLeaderCount: leaders.length,
    storeLeaderPreview: leaders.slice(0, 50),
    closedCount: closed.length,
    closedList: closed.slice(0, 300)
  };
}

// ── GET: activity log ──
function getReminderLog(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getOrCreateSheetWithHeaders(ss, RMD_LOG_SHEET, RMD_LOG_HEADERS);
  var last = sheet.getLastRow();
  var limit = parseInt(params.limit || '100', 10) || 100;
  if (last < 2) return { status: 'success', count: 0, data: [] };
  var vals = sheet.getRange(2, 1, last - 1, RMD_LOG_HEADERS.length).getValues();
  var out = [];
  for (var i = vals.length - 1; i >= 0 && out.length < limit; i--) {
    var r = vals[i];
    if (r.join('') === '') continue;
    var o = {};
    RMD_LOG_HEADERS.forEach(function(h, idx) { o[h] = r[idx]; });
    out.push(o);
  }
  return { status: 'success', count: out.length, data: out };
}

// ── POST: simpan token Fonnte (Script Properties) ──
function saveFonnteToken(body) {
  var token = (body.token || '').toString().trim();
  var props = PropertiesService.getScriptProperties();
  if (token) props.setProperty('FONNTE_TOKEN', token);
  else props.deleteProperty('FONNTE_TOKEN');
  return { status: 'success', hasToken: rmdHasToken(), tokenTail: rmdTokenTail() };
}

// ── POST: simpan template + campaign + master toko ──
function saveReminderSettings(body) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var t = body.templates || {};
  var m = body.master || {};
  var pairs = {};
  if (t.l1 !== undefined) pairs.template_l1 = t.l1;
  if (t.l2 !== undefined) pairs.template_l2 = t.l2;
  if (t.l3 !== undefined) pairs.template_l3 = t.l3;
  if (body.campaignName !== undefined) pairs.campaign_name = body.campaignName;
  var rk = body.rak || {};
  var rt = rk.templates || {};
  if (rt.l1 !== undefined) pairs.rak_template_l1 = rt.l1;
  if (rt.l2 !== undefined) pairs.rak_template_l2 = rt.l2;
  if (rt.l3 !== undefined) pairs.rak_template_l3 = rt.l3;
  if (rk.campaignName !== undefined) pairs.rak_campaign_name = rk.campaignName;
  var ft = body.foto || {};
  var ftt = ft.templates || {};
  if (ftt.l1 !== undefined) pairs.foto_template_l1 = ftt.l1;
  if (ftt.l2 !== undefined) pairs.foto_template_l2 = ftt.l2;
  if (ftt.l3 !== undefined) pairs.foto_template_l3 = ftt.l3;
  if (ft.campaignName !== undefined) pairs.foto_campaign_name = ft.campaignName;
  if (m.ssId       !== undefined) pairs.master_ss_id      = (m.ssId || '').toString().trim();
  if (m.sheetName  !== undefined) pairs.master_sheet_name = (m.sheetName || '').toString().trim();
  if (m.headerRow  !== undefined) pairs.master_header_row = (m.headerRow || '').toString().trim();
  rmdUpsertConfig(ss, pairs);
  return { status: 'success', saved: Object.keys(pairs).length };
}

// ── POST: upload database Store Leader ──
// mode 'replace' (default, perilaku lama): ganti SEMUA baris.
// mode 'merge': tambah / perbarui hanya Plant Code yang ada di file; baris lain TIDAK dihapus.
//   Field kosong di file tidak menimpa nilai lama.
function saveStoreLeaders(body) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getOrCreateSheetWithHeaders(ss, RMD_LEADER_SHEET, RMD_LEADER_HEADERS);
  var merge = (body.mode || '') === 'merge';
  var now = rmdNow();

  // baris masuk yang valid (unik per Plant Code)
  var seen = {}, incoming = [];
  (body.rows || []).forEach(function(r) {
    var pc = (r.plantCode || '').toString().toUpperCase().trim();
    if (!pc || seen[pc] || !rmdLooksLikePlantCode(pc)) return;
    seen[pc] = true;
    incoming.push({
      pc: pc,
      name:   (r.storeName || '').toString().trim(),
      leader: (r.storeLeader || '').toString().trim(),
      phone:  (r.phone || '').toString().trim(),
      city:   (r.city || '').toString().trim(),
      region: (r.region || '').toString().trim()
    });
  });

  var out = [], added = 0, updated = 0;
  if (merge) {
    var existing = rmdReadObjects(ss, RMD_LEADER_SHEET, RMD_LEADER_HEADERS);
    var idx = {};
    existing.forEach(function(o) {
      var pc = (o.plant_code || '').toString().toUpperCase().trim();
      if (!pc) return;
      idx[pc] = out.length;
      out.push([pc, (o.store_name || '').toString(), (o.store_leader || '').toString(), (o.phone || '').toString(),
                (o.city || '').toString(), (o.region || '').toString(), (o.updated_at || '').toString()]);
    });
    incoming.forEach(function(n) {
      if (idx[n.pc] !== undefined) {
        var row = out[idx[n.pc]];
        out[idx[n.pc]] = [n.pc, n.name || row[1], n.leader || row[2], n.phone || row[3], n.city || row[4], n.region || row[5], now];
        updated++;
      } else {
        idx[n.pc] = out.length;
        out.push([n.pc, n.name, n.leader, n.phone, n.city, n.region, now]);
        added++;
      }
    });
  } else {
    incoming.forEach(function(n) { out.push([n.pc, n.name, n.leader, n.phone, n.city, n.region, now]); });
    added = out.length;
  }

  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, RMD_LEADER_HEADERS.length).clearContent();
  }
  if (out.length) sheet.getRange(2, 1, out.length, RMD_LEADER_HEADERS.length).setValues(out);
  return { status: 'success', mode: merge ? 'merge' : 'replace', count: incoming.length, added: added, updated: updated, total: out.length };
}

// ── POST: upload Closed Stores (replace semua) ──
function saveClosedStores(body) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getOrCreateSheetWithHeaders(ss, RMD_CLOSED_SHEET, RMD_CLOSED_HEADERS);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, RMD_CLOSED_HEADERS.length).clearContent();
  }
  var now = rmdNow();
  var seen = {}, out = [];
  (body.rows || []).forEach(function(r) {
    var pc = (r.plantCode || '').toString().toUpperCase().trim();
    if (!pc || seen[pc] || !rmdLooksLikePlantCode(pc)) return;
    seen[pc] = true;
    var nm = (r.storeName || '').toString().trim();
    if (/^\d+$/.test(nm)) nm = '';   // serial tanggal Excel salah kolom
    out.push([pc, nm, now]);
  });
  if (out.length) sheet.getRange(2, 1, out.length, RMD_CLOSED_HEADERS.length).setValues(out);
  return { status: 'success', count: out.length };
}

// ── POST: kirim reminder WhatsApp lewat Fonnte ──
function sendReminder(body) {
  if ((body.campaign || '') === 'rak_samsung') return sendRakReminder(body);
  if ((body.campaign || '') === 'foto_ldu')    return sendFotoReminder(body);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var token = rmdToken();
  if (!token) return { status: 'error', message: 'Token Fonnte belum diset. Buka Settings dulu.' };

  var cfg = rmdGetConfig(ss);
  var sub = rmdSubmittedSet();
  var universe = rmdStoreUniverse(ss, cfg, sub.rows);
  var uMap = {};
  universe.forEach(function(s) { uMap[s.plantCode] = s; });
  var leaders = rmdLeaderMap(ss);
  var closed  = rmdClosedSet(ss);
  var counts  = rmdSentCounts(ss, sub.activeMonth);
  var logSheet = getOrCreateSheetWithHeaders(ss, RMD_LOG_SHEET, RMD_LOG_HEADERS);

  var pcs = (body.plantCodes || [])
    .map(function(x) { return (x || '').toString().toUpperCase().trim(); })
    .filter(function(x, i, a) { return x && a.indexOf(x) === i; });

  var results = [];
  pcs.forEach(function(pc) {
    var s = uMap[pc];
    if (!s)                { results.push({ plantCode: pc, ok: false, detail: 'Toko tidak ada di daftar' }); return; }
    if (sub.submitted[pc]) { results.push({ plantCode: pc, ok: false, detail: 'Sudah submit periode ini' }); return; }
    if (closed[pc])        { results.push({ plantCode: pc, ok: false, detail: 'Toko tutup' }); return; }

    var ld = leaders[pc] || {};
    var storeName = ld.storeName || s.storeName || pc;
    var phone = rmdNormalizePhone(ld.phone || '');
    if (!phone) { results.push({ plantCode: pc, storeName: storeName, ok: false, detail: 'Nomor HP tidak ada / invalid' }); return; }

    var cnt = counts[pc] || 0;
    var level = rmdLevelFromCount(cnt);
    var tpl = level === 1 ? cfg.template_l1 : level === 2 ? cfg.template_l2 : cfg.template_l3;
    var city = ld.city || s.city || '';
    var brandToko = detectBrandTokoGS(storeName);
    var msg = rmdRenderTemplate(tpl, {
      nama_toko: storeName,
      kode_toko: pc,
      store_leader: ld.storeLeader || '',
      city: city,
      region: ld.region || s.region || '',
      campaign: cfg.campaign_name || '',
      level: rmdLevelLabel(level),
      periode: sub.activeMonth
    });

    var ok = false, detail = '';
    try {
      var resp = UrlFetchApp.fetch(FONNTE_ENDPOINT, {
        method: 'post',
        muteHttpExceptions: true,
        headers: { 'Authorization': token },
        payload: { target: phone, message: msg, countryCode: '62' }
      });
      var code = resp.getResponseCode();
      var txt  = resp.getContentText();
      var pj = {};
      try { pj = JSON.parse(txt); } catch (e) {}
      ok = (code === 200) && (pj.status === true || pj.status === 'true' || (pj.status === undefined));
      detail = (pj.reason || pj.detail || (pj.id ? 'id ' + pj.id : '') || txt || ('HTTP ' + code)).toString().slice(0, 300);
    } catch (err) {
      detail = 'Fetch error: ' + err.message;
    }

    if (ok) counts[pc] = cnt + 1;
    logSheet.appendRow([
      rmdNow(), sub.activeMonth, pc, storeName, brandToko, city,
      rmdLevelLabel(level), phone, msg, ok ? 'sent' : 'failed', detail
    ]);
    results.push({ plantCode: pc, storeName: storeName, level: level, phone: phone, ok: ok, detail: detail });
  });

  var okN = results.filter(function(r) { return r.ok; }).length;
  return { status: 'success', sent: okN, failed: results.length - okN, results: results };
}

// ============================================================
// AUTO REMINDER — RAK AKSESORIS SAMSUNG
// Universe toko dikirim halaman (assets/data/rak-samsung.json → param `codes`); status submit dari sheet
// RAK_SAMSUNG; Store Leader & HP dari STORE_LEADER yang sama dengan LDU. Hitungan reminder & level
// dipisah dari LDU lewat kolom `period` di REMINDER_LOG = 'rak-samsung:yyyy-MM'.
// ============================================================
function rakPeriodKey(month) { return 'rak-samsung:' + month; }

var RAK_MONTH_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
function rakMonthName(m) {
  var p = (m || '').split('-');
  return p.length === 2 ? RAK_MONTH_ID[parseInt(p[1], 10) - 1] + ' ' + p[0] : (m || '');
}

// plant_code → true bila sudah ada baris RAK_SAMSUNG untuk bulan tsb
function rakSubmittedSet(month) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(RAK_SHEET);
  var m = {};
  if (!sheet || sheet.getLastRow() < 2) return m;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().forEach(function(r) {
    if (rmdReadMonth(r[0]) !== month) return;
    var pc = (r[1] || '').toString().toUpperCase().trim();
    if (pc) m[pc] = true;
  });
  return m;
}

function rakCodesFromParam(raw) {
  var seen = {}, out = [];
  (Array.isArray(raw) ? raw : (raw || '').toString().split(',')).forEach(function(x) {
    var pc = (x || '').toString().toUpperCase().trim();
    if (pc && !seen[pc] && rmdLooksLikePlantCode(pc)) { seen[pc] = true; out.push(pc); }
  });
  return out.slice(0, 300);
}

// ── GET: data Auto Reminder untuk Rak Samsung. ?action=getReminderData&campaign=rak_samsung&codes=S015,S018,... ──
function getRakReminderData(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = rmdGetConfig(ss);
  var month = rakMonthNow();
  var codes = rakCodesFromParam(params.codes);
  var leaders = rmdLeaderMap(ss), closed = rmdClosedSet(ss);
  var counts = rmdSentCounts(ss, rakPeriodKey(month));
  var subm = rakSubmittedSet(month);

  var data = [], pending = 0, done = 0;
  codes.forEach(function(pc) {
    if (closed[pc]) return;
    var ld = leaders[pc] || {};
    var phone = rmdNormalizePhone(ld.phone || '');
    var isSub = !!subm[pc];
    if (isSub) done++; else pending++;
    var cnt = counts[pc] || 0;
    data.push({
      plantCode: pc, storeName: ld.storeName || '', brandToko: 'Samsung Store', city: ld.city || '', region: ld.region || '',
      storeLeader: ld.storeLeader || '', phone: phone, phoneOk: !!phone,
      submitted: isSub, reminderCount: cnt, level: rmdLevelFromCount(cnt)
    });
  });
  data.sort(function(a, b) {
    if (a.submitted !== b.submitted) return a.submitted ? 1 : -1;
    return (b.level - a.level) || (a.plantCode < b.plantCode ? -1 : 1);
  });

  return {
    status: 'success', campaign: 'rak_samsung', activeMonth: month, campaignName: cfg.rak_campaign_name,
    hasToken: rmdHasToken(),
    templates: { l1: cfg.rak_template_l1, l2: cfg.rak_template_l2, l3: cfg.rak_template_l3 },
    count: data.length, pendingCount: pending, submittedCount: done, data: data
  };
}

// ── POST: kirim reminder WhatsApp Rak Samsung. body: { action:'sendReminder', campaign:'rak_samsung', plantCodes:[...] } ──
function sendRakReminder(body) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var token = rmdToken();
  if (!token) return { status: 'error', message: 'Token Fonnte belum diset. Buka Settings dulu.' };

  var cfg = rmdGetConfig(ss);
  var month = rakMonthNow();
  var key = rakPeriodKey(month);
  var leaders = rmdLeaderMap(ss), closed = rmdClosedSet(ss);
  var counts = rmdSentCounts(ss, key);
  var subm = rakSubmittedSet(month);
  var logSheet = getOrCreateSheetWithHeaders(ss, RMD_LOG_SHEET, RMD_LOG_HEADERS);

  var results = [];
  rakCodesFromParam(body.plantCodes).forEach(function(pc) {
    if (!/^S\d{3}$/.test(pc)) { results.push({ plantCode: pc, ok: false, detail: 'Bukan toko Samsung Store (kode S###)' }); return; }
    if (subm[pc])   { results.push({ plantCode: pc, ok: false, detail: 'Sudah submit periode ini' }); return; }
    if (closed[pc]) { results.push({ plantCode: pc, ok: false, detail: 'Toko tutup' }); return; }
    var ld = leaders[pc];
    if (!ld)        { results.push({ plantCode: pc, ok: false, detail: 'Store Leader belum ada di database (import di Settings)' }); return; }
    var storeName = ld.storeName || pc;
    var phone = rmdNormalizePhone(ld.phone || '');
    if (!phone)     { results.push({ plantCode: pc, storeName: storeName, ok: false, detail: 'Nomor HP tidak ada / invalid' }); return; }

    var cnt = counts[pc] || 0, level = rmdLevelFromCount(cnt);
    var tpl = level === 1 ? cfg.rak_template_l1 : level === 2 ? cfg.rak_template_l2 : cfg.rak_template_l3;
    var msg = rmdRenderTemplate(tpl, {
      nama_toko: storeName, kode_toko: pc, store_leader: ld.storeLeader || '', city: ld.city || '',
      region: ld.region || '', campaign: cfg.rak_campaign_name || '', level: rmdLevelLabel(level), periode: rakMonthName(month)
    });

    var ok = false, detail = '';
    try {
      var resp = UrlFetchApp.fetch(FONNTE_ENDPOINT, {
        method: 'post', muteHttpExceptions: true, headers: { 'Authorization': token },
        payload: { target: phone, message: msg, countryCode: '62' }
      });
      var code = resp.getResponseCode(), txt = resp.getContentText(), pj = {};
      try { pj = JSON.parse(txt); } catch (e) {}
      ok = (code === 200) && (pj.status === true || pj.status === 'true' || (pj.status === undefined));
      detail = (pj.reason || pj.detail || (pj.id ? 'id ' + pj.id : '') || txt || ('HTTP ' + code)).toString().slice(0, 300);
    } catch (err) { detail = 'Fetch error: ' + err.message; }

    if (ok) counts[pc] = cnt + 1;
    logSheet.appendRow([rmdNow(), key, pc, storeName, 'Samsung Store', ld.city || '', rmdLevelLabel(level), phone, msg, ok ? 'sent' : 'failed', detail]);
    results.push({ plantCode: pc, storeName: storeName, level: level, phone: phone, ok: ok, detail: detail });
  });

  var okN = results.filter(function(r) { return r.ok; }).length;
  return { status: 'success', sent: okN, failed: results.length - okN, results: results };
}

// ============================================================
// AUTO REMINDER — FOTO LDU & WALLBAY (toko sudah submit LDU bulan ini tetapi belum ada satu pun foto)
// Universe & status submit memakai jalur yang sama dengan reminder LDU (rmdSubmittedSet). Foto dihitung dari
// kolom <Brand>_LDU_Foto / _LDU2_Foto / _Wallbay_Foto / _Wallbay2_Foto pada baris periode aktif.
// Hitungan reminder & level dipisah lewat REMINDER_LOG.period = 'foto-ldu:yyyy-MM'.
// ============================================================
function fotoPeriodKey(month) { return 'foto-ldu:' + month; }
var FOTO_COL_RE_GS = /_(LDU2?|Wallbay2?)_Foto$/;

// { activeMonth, submitted:{pc:true}, fotoBy:{pc:jumlah foto}, rows } — foto hanya dihitung utk toko yang submit periode aktif
function rmdFotoState() {
  var sub = rmdSubmittedSet();
  var fotoBy = {};
  sub.rows.forEach(function(r) {
    var pc = (r['Plant Code'] || '').toString().toUpperCase().trim();
    if (!pc || !sub.submitted[pc]) return;
    var n = 0;
    Object.keys(r).forEach(function(k) { if (FOTO_COL_RE_GS.test(k) && r[k]) n++; });
    fotoBy[pc] = n;
  });
  sub.fotoBy = fotoBy;
  return sub;
}

// Kirim 1 pesan lewat Fonnte → { ok, detail }
function rmdFonnteSend(token, phone, msg) {
  var ok = false, detail = '';
  try {
    var resp = UrlFetchApp.fetch(FONNTE_ENDPOINT, {
      method: 'post', muteHttpExceptions: true, headers: { 'Authorization': token },
      payload: { target: phone, message: msg, countryCode: '62' }
    });
    var code = resp.getResponseCode(), txt = resp.getContentText(), pj = {};
    try { pj = JSON.parse(txt); } catch (e) {}
    ok = (code === 200) && (pj.status === true || pj.status === 'true' || (pj.status === undefined));
    detail = (pj.reason || pj.detail || (pj.id ? 'id ' + pj.id : '') || txt || ('HTTP ' + code)).toString().slice(0, 300);
  } catch (err) { detail = 'Fetch error: ' + err.message; }
  return { ok: ok, detail: detail };
}

// ── GET: ?action=getReminderData&campaign=foto_ldu ──
// data[] = toko yang SUDAH submit LDU periode ini; submitted:true berarti sudah ada foto, false = belum upload foto.
function getFotoReminderData(params) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = rmdGetConfig(ss);
  var st = rmdFotoState();
  var universe = rmdStoreUniverse(ss, cfg, st.rows);
  var closed = rmdClosedSet(ss), leaders = rmdLeaderMap(ss);
  var counts = rmdSentCounts(ss, fotoPeriodKey(st.activeMonth));
  var fCity = (params.city || '').toString().trim().toLowerCase();
  var fBrand = (params.brand || '').toString().trim().toLowerCase();

  var data = [], pending = 0, done = 0;
  universe.forEach(function(s) {
    var pc = s.plantCode;
    if (closed[pc] || !st.submitted[pc]) return;          // toko tutup / belum submit LDU: bukan bagian kampanye foto
    var ld = leaders[pc] || {};
    var storeName = ld.storeName || s.storeName || pc;
    var city = ld.city || s.city || '';
    var brandToko = detectBrandTokoGS(storeName);
    if (fCity && city.toLowerCase() !== fCity) return;
    if (fBrand && brandToko.toLowerCase() !== fBrand) return;
    var nFoto = st.fotoBy[pc] || 0, hasFoto = nFoto > 0;
    if (hasFoto) done++; else pending++;
    var phone = rmdNormalizePhone(ld.phone || '');
    var cnt = counts[pc] || 0;
    data.push({
      plantCode: pc, storeName: storeName, brandToko: brandToko, city: city, region: ld.region || s.region || '',
      storeLeader: ld.storeLeader || '', phone: phone, phoneOk: !!phone,
      submitted: hasFoto, fotoCount: nFoto, reminderCount: cnt, level: rmdLevelFromCount(cnt)
    });
  });
  data.sort(function(a, b) {
    if (a.submitted !== b.submitted) return a.submitted ? 1 : -1;
    return (b.level - a.level) || (a.plantCode < b.plantCode ? -1 : 1);
  });
  return {
    status: 'success', campaign: 'foto_ldu', activeMonth: st.activeMonth, campaignName: cfg.foto_campaign_name,
    hasToken: rmdHasToken(), templates: { l1: cfg.foto_template_l1, l2: cfg.foto_template_l2, l3: cfg.foto_template_l3 },
    count: data.length, pendingCount: pending, submittedCount: done, data: data
  };
}

// ── POST: { action:'sendReminder', campaign:'foto_ldu', plantCodes:[...] } ──
function sendFotoReminder(body) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var token = rmdToken();
  if (!token) return { status: 'error', message: 'Token Fonnte belum diset. Buka Settings dulu.' };

  var cfg = rmdGetConfig(ss);
  var st = rmdFotoState();
  var universe = rmdStoreUniverse(ss, cfg, st.rows);
  var uMap = {};
  universe.forEach(function(s) { uMap[s.plantCode] = s; });
  var leaders = rmdLeaderMap(ss), closed = rmdClosedSet(ss);
  var key = fotoPeriodKey(st.activeMonth);
  var counts = rmdSentCounts(ss, key);
  var logSheet = getOrCreateSheetWithHeaders(ss, RMD_LOG_SHEET, RMD_LOG_HEADERS);

  var results = [];
  rakCodesFromParam(body.plantCodes).forEach(function(pc) {
    var s = uMap[pc];
    if (!s)                { results.push({ plantCode: pc, ok: false, detail: 'Toko tidak ada di daftar' }); return; }
    if (!st.submitted[pc]) { results.push({ plantCode: pc, ok: false, detail: 'Belum submit LDU periode ini — gunakan reminder LDU' }); return; }
    if ((st.fotoBy[pc] || 0) > 0) { results.push({ plantCode: pc, ok: false, detail: 'Sudah ada foto periode ini' }); return; }
    if (closed[pc])        { results.push({ plantCode: pc, ok: false, detail: 'Toko tutup' }); return; }

    var ld = leaders[pc] || {};
    var storeName = ld.storeName || s.storeName || pc;
    var phone = rmdNormalizePhone(ld.phone || '');
    if (!phone) { results.push({ plantCode: pc, storeName: storeName, ok: false, detail: 'Nomor HP tidak ada / invalid' }); return; }

    var cnt = counts[pc] || 0, level = rmdLevelFromCount(cnt);
    var tpl = level === 1 ? cfg.foto_template_l1 : level === 2 ? cfg.foto_template_l2 : cfg.foto_template_l3;
    var city = ld.city || s.city || '';
    var msg = rmdRenderTemplate(tpl, {
      nama_toko: storeName, kode_toko: pc, store_leader: ld.storeLeader || '', city: city, region: ld.region || s.region || '',
      campaign: cfg.foto_campaign_name || '', level: rmdLevelLabel(level), periode: rakMonthName(st.activeMonth)
    });
    var r = rmdFonnteSend(token, phone, msg);
    if (r.ok) counts[pc] = cnt + 1;
    logSheet.appendRow([rmdNow(), key, pc, storeName, detectBrandTokoGS(storeName), city, rmdLevelLabel(level), phone, msg, r.ok ? 'sent' : 'failed', r.detail]);
    results.push({ plantCode: pc, storeName: storeName, level: level, phone: phone, ok: r.ok, detail: r.detail });
  });

  var okN = results.filter(function(r) { return r.ok; }).length;
  return { status: 'success', sent: okN, failed: results.length - okN, results: results };
}

// ── Test helpers (jalankan dari editor) ──
function testGetReminderData() {
  Logger.log(JSON.stringify(getReminderData({}), null, 2).substring(0, 4000));
}
function testGetReminderSettings() {
  Logger.log(JSON.stringify(getReminderSettings(), null, 2).substring(0, 4000));
}
function testSendReminder() {
  // Ganti 'E005' dengan plant code toko yang BELUM submit & punya nomor HP di STORE_LEADER
  Logger.log(JSON.stringify(sendReminder({ plantCodes: ['E005'] }), null, 2));
}
