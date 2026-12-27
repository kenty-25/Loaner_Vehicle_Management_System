const LVMS_SCHEMA_VERSION = '2';
const LVMS_SPREADSHEET_PROPERTY = 'LVMS_SPREADSHEET_ID';
const LVMS_SETUP_OPERATOR_PROPERTY = 'LVMS_SETUP_ADMIN_EMAIL';
const LVMS_SCHEMA = [
  {
    name: 'Vehicles',
    headers: [
      'vehicle_id', 'plate_number', 'vehicle_name', 'vehicle_type', 'maker',
      'model', 'color', 'status', 'inspection_date', 'notes', 'created_at',
      'updated_at', 'deleted_at'
    ]
  },
  {
    name: 'Reservations',
    headers: [
      'reservation_id', 'vehicle_id', 'customer_number', 'customer_name',
      'status', 'scheduled_start', 'scheduled_end', 'actual_start',
      'actual_end', 'mileage_start', 'mileage_end', 'staff_id',
      'return_staff_id', 'notes', 'created_at', 'updated_at', 'deleted_at',
      'return_condition'
    ],
    previousHeaders: [
      'reservation_id', 'vehicle_id', 'customer_number', 'customer_name',
      'status', 'scheduled_start', 'scheduled_end', 'actual_start',
      'actual_end', 'mileage_start', 'mileage_end', 'staff_id',
      'return_staff_id', 'notes', 'created_at', 'updated_at', 'deleted_at'
    ]
  },
  {
    name: 'Maintenance',
    headers: [
      'maintenance_id', 'vehicle_id', 'maintenance_type', 'title', 'start_at',
      'end_at', 'actual_end', 'status', 'vendor', 'cost', 'notes', 'staff_id',
      'created_at'
    ]
  },
  {
    name: 'Users',
    headers: ['staff_id', 'email', 'staff_name', 'role', 'status', 'created_at']
  },
  {
    name: 'History',
    headers: [
      'history_id', 'staff_id', 'action', 'target_type', 'target_id',
      'old_value', 'new_value', 'created_at'
    ]
  },
  {
    name: 'Settings',
    headers: ['key', 'value', 'updated_at']
  }
];

function initializeLvmsSpreadsheet_() {
  const lock = LockService.getScriptLock();
  let locked = false;

  try {
    lock.waitLock(30000);
    locked = true;

    const spreadsheetId = PropertiesService.getScriptProperties()
      .getProperty(LVMS_SPREADSHEET_PROPERTY);
    if (!spreadsheetId) {
      throw new Error(
        'スクリプト プロパティ LVMS_SPREADSHEET_ID を設定してください。'
      );
    }

    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    const defaultSheet = spreadsheet.getSheetByName('シート1');
    const plans = LVMS_SCHEMA.map(function (schema) {
      const sheet = spreadsheet.getSheetByName(schema.name);

      if (!sheet) {
        const canReuseDefault = schema.name === 'Vehicles' &&
          defaultSheet &&
          !lvmsRangeHasContent_(
            defaultSheet,
            1,
            1,
            defaultSheet.getLastRow(),
            defaultSheet.getLastColumn()
          );
        return {
          schema: schema,
          sheet: canReuseDefault ? defaultSheet : null,
          action: canReuseDefault ? 'rename' : 'create'
        };
      }

      const lastRow = sheet.getLastRow();
      const lastColumn = sheet.getLastColumn();
      const hasValues = lvmsRangeHasContent_(
        sheet, 1, 1, lastRow, lastColumn
      );
      const headers = lastColumn > 0
        ? sheet.getRange(1, 1, 1, schema.headers.length).getDisplayValues()[0]
        : [];
      const headerMatches = schema.headers.every(function (header, index) {
        return headers[index] === header;
      });
      const previousHeaders = schema.previousHeaders || [];
      const previousHeaderMatches = previousHeaders.length > 0 &&
        previousHeaders.every(function (header, index) {
          return headers[index] === header;
        });
      const hasExtraValues = lastColumn > schema.headers.length &&
        lvmsRangeHasContent_(
          sheet,
          1,
          schema.headers.length + 1,
          lastRow,
          lastColumn - schema.headers.length
        );

      if (headerMatches && !hasExtraValues) {
        return { schema: schema, sheet: sheet, action: 'keep' };
      }
      if (previousHeaderMatches &&
          !lvmsRangeHasContent_(
            sheet,
            1,
            previousHeaders.length + 1,
            lastRow,
            Math.max(1, lastColumn - previousHeaders.length)
          )) {
        return {
          schema: schema,
          sheet: sheet,
          action: 'append_return_condition'
        };
      }
      if (!hasValues) {
        return { schema: schema, sheet: sheet, action: 'write_headers' };
      }

      throw new Error(
        '既存シート「' + schema.name +
        '」の列構成が想定と異なります。変更せず停止しました。'
      );
    });

    const settingsPlan = plans.filter(function (plan) {
      return plan.schema.name === 'Settings';
    })[0];
    let updateVersionRow = null;
    if (settingsPlan.action === 'keep') {
      const settingsSheet = settingsPlan.sheet;
      const lastRow = settingsSheet.getLastRow();
      const rows = lastRow > 1
        ? settingsSheet.getRange(2, 1, lastRow - 1, 3).getValues()
        : [];
      const versions = rows.filter(function (row) {
        return row[0] === 'schema_version';
      });
      const hasV1Migration = plans.some(function (plan) {
        return plan.action === 'append_return_condition';
      });

      if (versions.length > 1 ||
          (versions.length === 1 && String(versions[0][1]) !== LVMS_SCHEMA_VERSION &&
            !(String(versions[0][1]) === '1' && hasV1Migration))) {
        throw new Error(
          'Settingsのschema_versionが一致しません。変更せず停止しました。'
        );
      }
      settingsPlan.addVersion = versions.length === 0;
      if (versions.length === 1) {
        updateVersionRow = versions[0].rowNumber || rows.indexOf(versions[0]) + 2;
        if (String(versions[0][1]) !== LVMS_SCHEMA_VERSION) {
          updateVersionRow = rows.indexOf(versions[0]) + 2;
        }
      }
    } else {
      settingsPlan.addVersion = true;
    }

    const initialized = [];
    const alreadyValid = [];
    let settingsSheet;

    plans.forEach(function (plan) {
      let sheet = plan.sheet;

      if (plan.action === 'create') {
        sheet = spreadsheet.insertSheet(plan.schema.name);
        sheet.getRange(1, 1, 1, plan.schema.headers.length)
          .setValues([plan.schema.headers]);
        initialized.push(plan.schema.name);
      } else if (plan.action === 'rename') {
        sheet.setName(plan.schema.name);
        sheet.getRange(1, 1, 1, plan.schema.headers.length)
          .setValues([plan.schema.headers]);
        initialized.push(plan.schema.name);
      } else if (plan.action === 'write_headers') {
        sheet.getRange(1, 1, 1, plan.schema.headers.length)
          .setValues([plan.schema.headers]);
        initialized.push(plan.schema.name);
      } else if (plan.action === 'append_return_condition') {
        sheet.getRange(1, plan.schema.headers.length)
          .setValue('return_condition');
        initialized.push(plan.schema.name);
      } else {
        alreadyValid.push(plan.schema.name);
      }

      if (plan.schema.name === 'Settings') {
        settingsSheet = sheet;
      }
    });

    if (settingsPlan.addVersion) {
      settingsSheet.appendRow([
        'schema_version', LVMS_SCHEMA_VERSION, new Date()
      ]);
    } else if (updateVersionRow) {
      settingsSheet.getRange(updateVersionRow, 2).setValue(LVMS_SCHEMA_VERSION);
      settingsSheet.getRange(updateVersionRow, 3).setValue(new Date());
    }

    SpreadsheetApp.flush();
    Logger.log(JSON.stringify({
      initialized: initialized,
      alreadyValid: alreadyValid,
      schemaVersion: LVMS_SCHEMA_VERSION
    }));
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}

function assertSetupSheetHeaders_(sheet, sheetName) {
  const schema = LVMS_SCHEMA.filter(function (item) {
    return item.name === sheetName;
  })[0];
  assertLvms_(
    sheet && sheet.getLastColumn() === schema.headers.length &&
      schema.headers.every(function (header, index) {
        return sheet.getRange(1, index + 1).getDisplayValue() === header;
      }),
    'SYSTEM_ERROR',
    '初期管理者登録前にシート構成を確認してください: ' + sheetName
  );
}

function lvmsRangeHasContent_(sheet, startRow, startColumn, numRows, numColumns) {
  if (numRows < 1 || numColumns < 1) {
    return false;
  }

  const range = sheet.getRange(startRow, startColumn, numRows, numColumns);
  const values = range.getValues();
  const formulas = range.getFormulas();

  return values.some(function (row, rowIndex) {
    return row.some(function (value, columnIndex) {
      return value !== '' || formulas[rowIndex][columnIndex] !== '';
    });
  });
}

function initializeLvmsSpreadsheet() {
  assertSetupOperator_();
  return initializeLvmsSpreadsheet_();
}

function assertSetupOperator_() {
  const properties = PropertiesService.getScriptProperties();
  const approvedEmail = normalizeEmail_(
    properties.getProperty(LVMS_SETUP_OPERATOR_PROPERTY)
  );
  const activeEmail = normalizeEmail_(Session.getActiveUser().getEmail());
  assertLvms_(
    approvedEmail && activeEmail && approvedEmail === activeEmail,
    'PERMISSION_DENIED',
    'Apps Scriptのスクリプトプロパティに承認済み管理者メールを設定して実行してください。'
  );
  return activeEmail;
}

function bootstrapLvmsFirstAdmin() {
  assertSetupOperator_();
  bootstrapLvmsFirstAdmin_();
  PropertiesService.getScriptProperties()
    .deleteProperty(LVMS_SETUP_OPERATOR_PROPERTY);
}

function bootstrapLvmsFirstAdmin_() {
  const lock = LockService.getScriptLock();
  let locked = false;

  try {
    lock.waitLock(30000);
    locked = true;

    const email = Session.getActiveUser().getEmail().trim().toLowerCase();
    if (!email) {
      throw new Error(
        '実行ユーザーのメールアドレスを取得できません。認証設定を確認してください。'
      );
    }

    const spreadsheetId = PropertiesService.getScriptProperties()
      .getProperty(LVMS_SPREADSHEET_PROPERTY);
    if (!spreadsheetId) {
      throw new Error(
        'スクリプト プロパティ LVMS_SPREADSHEET_ID を設定してください。'
      );
    }

    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    const usersSheet = spreadsheet.getSheetByName('Users');
    const historySheet = spreadsheet.getSheetByName('History');
    assertSetupSheetHeaders_(usersSheet, 'Users');
    assertSetupSheetHeaders_(historySheet, 'History');
    if (usersSheet.getLastRow() > 1) {
      throw new Error(
        '初期管理者登録はUsersシートにスタッフがいない場合のみ実行できます。'
      );
    }

    const staffId = Utilities.getUuid();
    usersSheet.appendRow([
      staffId, email, email, 'ADMIN', 'ACTIVE', new Date()
    ]);
    historySheet.appendRow([
      Utilities.getUuid(), staffId, 'INITIAL_ADMIN_BOOTSTRAPPED',
      'USER', staffId, '', '', new Date()
    ]);
    Logger.log('初期管理者を登録しました。staff_id=' + staffId);
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}
