function getLvmsSpreadsheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties()
    .getProperty(LVMS_SPREADSHEET_PROPERTY);
  assertLvms_(
    spreadsheetId,
    'SYSTEM_ERROR',
    'スプレッドシートの接続設定がありません。'
  );
  return SpreadsheetApp.openById(spreadsheetId);
}

function readTable_(sheetName) {
  const sheet = getLvmsSpreadsheet_().getSheetByName(sheetName);
  assertLvms_(sheet, 'SYSTEM_ERROR', '必要なシートがありません: ' + sheetName);
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  assertLvms_(lastColumn > 0, 'SYSTEM_ERROR', 'シートのヘッダーがありません: ' + sheetName);
  const headers = validateTableHeaders_(sheetName, sheet);
  const values = sheet.getRange(1, 1, Math.max(lastRow, 1), lastColumn).getValues();
  return values.slice(1).map(function (row, index) {
    const record = {};
    headers.forEach(function (header, columnIndex) {
      record[header] = row[columnIndex];
    });
    record.__rowNumber = index + 2;
    return record;
  }).filter(function (record) {
    return Object.keys(record).some(function (key) {
      return key !== '__rowNumber' && record[key] !== '';
    });
  });
}

function getTableHeaders_(sheetName) {
  const sheet = getLvmsSpreadsheet_().getSheetByName(sheetName);
  assertLvms_(sheet && sheet.getLastColumn() > 0, 'SYSTEM_ERROR', 'シートがありません: ' + sheetName);
  return validateTableHeaders_(sheetName, sheet);
}

function validateTableHeaders_(sheetName, sheet) {
  const schema = LVMS_SCHEMA.filter(function (item) {
    return item.name === sheetName;
  })[0];
  assertLvms_(schema, 'SYSTEM_ERROR', '未定義のシートです: ' + sheetName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn())
    .getDisplayValues()[0];
  assertLvms_(
    headers.length === schema.headers.length &&
      schema.headers.every(function (header, index) {
        return headers[index] === header;
      }),
    'SYSTEM_ERROR',
    'シート列構成が現在のスキーマと一致しません: ' + sheetName
  );
  return headers;
}

function findRecordById_(sheetName, idField, id) {
  const record = readTable_(sheetName).filter(function (row) {
    return String(row[idField]) === String(id);
  })[0];
  return record || null;
}

function insertRecord_(sheetName, record) {
  const sheet = getLvmsSpreadsheet_().getSheetByName(sheetName);
  assertLvms_(sheet, 'SYSTEM_ERROR', '必要なシートがありません: ' + sheetName);
  const headers = getTableHeaders_(sheetName);
  const values = headers.map(function (header) {
    return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([values]);
  return record;
}

function updateRecord_(sheetName, idField, id, updates) {
  const sheet = getLvmsSpreadsheet_().getSheetByName(sheetName);
  assertLvms_(sheet, 'SYSTEM_ERROR', '必要なシートがありません: ' + sheetName);
  const record = findRecordById_(sheetName, idField, id);
  assertLvms_(record, 'VALIDATION_ERROR', '対象データが見つかりません。');
  const headers = getTableHeaders_(sheetName);
  const row = headers.map(function (header) {
    return Object.prototype.hasOwnProperty.call(updates, header)
      ? updates[header]
      : record[header];
  });
  sheet.getRange(record.__rowNumber, 1, 1, headers.length).setValues([row]);
  const result = {};
  headers.forEach(function (header, index) {
    result[header] = row[index];
  });
  return result;
}

function appendHistory_(actor, action, targetType, targetId, oldRecord, newRecord) {
  const history = {
    history_id: newId_(),
    staff_id: actor.staffId,
    action: action,
    target_type: targetType,
    target_id: targetId,
    old_value: oldRecord ? JSON.stringify(safeHistoryRecord_(oldRecord)) : '',
    new_value: newRecord ? JSON.stringify(safeHistoryRecord_(newRecord)) : '',
    created_at: new Date()
  };
  insertRecord_('History', history);
}

function getSetting_(key) {
  return readTable_('Settings').filter(function (row) {
    return String(row.key) === key;
  }).map(function (row) {
    return String(row.value || '');
  })[0] || '';
}

function setSetting_(key, value) {
  const sheet = getLvmsSpreadsheet_().getSheetByName('Settings');
  assertLvms_(sheet, 'SYSTEM_ERROR', 'Settingsシートがありません。');
  const setting = readTable_('Settings').filter(function (row) {
    return String(row.key) === key;
  })[0];
  if (setting) {
    return updateRecord_('Settings', 'key', key, {
      value: value,
      updated_at: new Date()
    });
  }
  return insertRecord_('Settings', {
    key: key,
    value: value,
    updated_at: new Date()
  });
}
