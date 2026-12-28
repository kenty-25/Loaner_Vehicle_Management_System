const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function createLvmsContext() {
  const context = {
    console,
    Number,
    Date,
    Math,
    JSON,
    String,
    Object,
    Array,
    RegExp,
    Error,
    isFinite,
    email: '',
    Session: {
      getActiveUser() {
        return { getEmail: () => context.email };
      }
    }
  };
  vm.createContext(context);
  ['Utils.js', 'Auth.js', 'ReservationService.js', 'Api.js'].forEach((file) => {
    const source = fs.readFileSync(
      path.join(__dirname, '..', 'src', file),
      'utf8'
    );
    vm.runInContext(source, context, { filename: file });
  });
  return context;
}

function createSetupContext() {
  const sheets = {};

  class FakeRange {
    constructor(sheet, row, column, rowCount, columnCount) {
      Object.assign(this, { sheet, row, column, rowCount, columnCount });
    }

    getValues() {
      return this.read(false);
    }

    getFormulas() {
      return Array.from({ length: this.rowCount }, () =>
        Array(this.columnCount).fill(''));
    }

    getDisplayValues() {
      return this.read(true);
    }

    getDisplayValue() {
      return this.read(true)[0][0];
    }

    read(display) {
      return Array.from({ length: this.rowCount }, (_, rowOffset) =>
        Array.from({ length: this.columnCount }, (_, columnOffset) => {
          const value = this.sheet.rows[this.row - 1 + rowOffset]?.[
            this.column - 1 + columnOffset
          ] ?? '';
          return display ? String(value) : value;
        }));
    }

    setValues(values) {
      values.forEach((row, rowOffset) => row.forEach((value, columnOffset) => {
        this.write(this.row + rowOffset, this.column + columnOffset, value);
      }));
      return this;
    }

    setValue(value) {
      this.write(this.row, this.column, value);
      return this;
    }

    write(row, column, value) {
      while (this.sheet.rows.length < row) this.sheet.rows.push([]);
      while (this.sheet.rows[row - 1].length < column) {
        this.sheet.rows[row - 1].push('');
      }
      this.sheet.rows[row - 1][column - 1] = value;
    }
  }

  class FakeSheet {
    constructor(name, rows = []) {
      this.name = name;
      this.rows = rows.map((row) => row.slice());
    }

    getLastRow() {
      for (let index = this.rows.length - 1; index >= 0; index -= 1) {
        if (this.rows[index].some((value) => value !== '')) return index + 1;
      }
      return 0;
    }

    getLastColumn() {
      return this.rows.reduce((max, row) => {
        let last = row.length;
        while (last > 0 && row[last - 1] === '') last -= 1;
        return Math.max(max, last);
      }, 0);
    }

    getRange(row, column, rowCount = 1, columnCount = 1) {
      return new FakeRange(this, row, column, rowCount, columnCount);
    }

    appendRow(row) {
      this.rows.push(row.slice());
      return this;
    }

    setName(name) {
      delete sheets[this.name];
      this.name = name;
      sheets[name] = this;
    }
  }

  const spreadsheet = {
    getSheetByName(name) {
      return sheets[name] || null;
    },
    insertSheet(name) {
      const sheet = new FakeSheet(name);
      sheets[name] = sheet;
      return sheet;
    }
  };
  const reservationsV1 = [
    'reservation_id', 'vehicle_id', 'customer_number', 'customer_name',
    'status', 'scheduled_start', 'scheduled_end', 'actual_start',
    'actual_end', 'mileage_start', 'mileage_end', 'staff_id',
    'return_staff_id', 'notes', 'created_at', 'updated_at', 'deleted_at'
  ];
  const otherSchemas = {
    Vehicles: [
      'vehicle_id', 'plate_number', 'vehicle_name', 'vehicle_type', 'maker',
      'model', 'color', 'status', 'inspection_date', 'notes', 'created_at',
      'updated_at', 'deleted_at'
    ],
    Maintenance: [
      'maintenance_id', 'vehicle_id', 'maintenance_type', 'title', 'start_at',
      'end_at', 'actual_end', 'status', 'vendor', 'cost', 'notes', 'staff_id',
      'created_at'
    ],
    Users: ['staff_id', 'email', 'staff_name', 'role', 'status', 'created_at'],
    History: [
      'history_id', 'staff_id', 'action', 'target_type', 'target_id',
      'old_value', 'new_value', 'created_at'
    ],
    Settings: ['key', 'value', 'updated_at']
  };
  Object.entries(otherSchemas).forEach(([name, headers]) => {
    sheets[name] = new FakeSheet(name, [headers]);
  });
  const reservationData = [
    'r-1', 'v-1', 'C-1', '顧客A', 'RETURNED',
    '2026-03-01T10:00:00+09:00', '2026-03-01T12:00:00+09:00',
    '2026-03-01T10:05:00+09:00', '2026-03-01T11:55:00+09:00',
    120, 130, 'staff-1', 'staff-1', '', new Date(), new Date(), ''
  ];
  sheets.Reservations = new FakeSheet('Reservations', [
    reservationsV1,
    reservationData
  ]);
  sheets.Settings.rows.push(['schema_version', '1', new Date()]);

  const context = {
    console,
    Date,
    Object,
    Array,
    Math,
    String,
    Number,
    JSON,
    Logger: { log() {} },
    LockService: {
      getScriptLock() {
        return { waitLock() {}, releaseLock() {} };
      }
    },
    email: '',
    Session: {
      getActiveUser() {
        return { getEmail: () => context.email };
      }
    },
    scriptProperties: {
      LVMS_SPREADSHEET_ID: 'spreadsheet-id',
      LVMS_SETUP_ADMIN_EMAIL: 'admin@example.com'
    },
    PropertiesService: {
      getScriptProperties() {
        return {
          getProperty: (key) => context.scriptProperties[key] || null,
          deleteProperty: (key) => delete context.scriptProperties[key]
        };
      }
    },
    SpreadsheetApp: {
      openById() {
        return spreadsheet;
      },
      flush() {}
    },
    Utilities: { getUuid: () => 'uuid' }
  };
  vm.createContext(context);
  const utils = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'Utils.js'),
    'utf8'
  );
  vm.runInContext(utils, context, { filename: 'Utils.js' });
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'Setup.js'),
    'utf8'
  );
  vm.runInContext(source, context, { filename: 'Setup.js' });
  return { context, sheets, reservationData };
}

function createClientHelperContext(helperNames, apiResponses) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Client.html'), 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'Client script is available');
  const marker = "    document.addEventListener('click', function (event) {";
  const assignments = helperNames.map((name) =>
    `    window.__test_${name} = ${name};`
  ).join('\n');
  const script = match[1].replace(marker, `${assignments}\n${marker}`);
  assert.notEqual(script, match[1], 'Requested client helpers can be exposed for this test');
  const runner = {
    successHandler: null,
    withSuccessHandler(handler) {
      this.successHandler = handler;
      return this;
    },
    withFailureHandler() { return this; },
    apiGetAppContext() {}
  };
  Object.entries(apiResponses || {}).forEach(([name, data]) => {
    runner[name] = function () {
      this.successHandler({ success: true, data });
    };
  });
  const context = {
    window: {},
    document: { addEventListener() {} },
    google: { script: { run: runner } }
  };
  vm.createContext(context);
  vm.runInContext(script, context, { filename: 'Client.html' });
  return context.window;
}

test('reservation intervals are half-open: adjacent periods do not overlap', () => {
  const context = createLvmsContext();
  assert.equal(context.intervalOverlaps_(0, 10, 10, 20), false);
  assert.equal(context.intervalOverlaps_(0, 11, 10, 20), true);
  assert.equal(context.intervalOverlaps_(10, 20, 0, 10), false);
});

test('cancelled reservations do not block availability; rented reservations stay open-ended', () => {
  const context = createLvmsContext();
  const cancelled = context.reservationWindow_({
    status: 'CANCELLED',
    scheduled_start: '2026-03-01T10:00:00+09:00',
    scheduled_end: '2026-03-01T12:00:00+09:00'
  });
  const rented = context.reservationWindow_({
    status: 'RENTED',
    scheduled_start: '2026-03-01T10:00:00+09:00',
    scheduled_end: '2026-03-01T12:00:00+09:00',
    actual_start: '2026-03-01T10:15:00+09:00',
    actual_end: ''
  });
  assert.equal(cancelled, null);
  assert.equal(rented.end, Number.POSITIVE_INFINITY);
  assert.ok(rented.start < Date.parse('2026-03-02T00:00:00+09:00'));
});

test('availability search excludes overlapping reservation and maintenance periods', () => {
  const context = createLvmsContext();
  const start = '2026-03-01T10:00:00+09:00';
  const end = '2026-03-01T12:00:00+09:00';
  const tables = {
    Vehicles: [{
      vehicle_id: 'v1', plate_number: '品川500あ1234',
      vehicle_name: '車両A', status: 'ACTIVE'
    }],
    Reservations: [{
      reservation_id: 'r1', vehicle_id: 'v1', status: 'RESERVED',
      scheduled_start: '2026-03-01T12:00:00+09:00',
      scheduled_end: '2026-03-01T13:00:00+09:00'
    }],
    Maintenance: []
  };
  context.readTable_ = (name) => tables[name] || [];
  assert.equal(context.searchAvailability_({ startAt: start, endAt: end })[0].available, true);
  tables.Reservations[0].scheduled_start = '2026-03-01T11:59:00+09:00';
  assert.equal(context.searchAvailability_({ startAt: start, endAt: end })[0].available, false);
  tables.Reservations = [];
  tables.Maintenance.push({
    maintenance_id: 'm1', vehicle_id: 'v1', status: 'SCHEDULED',
    start_at: '2026-03-01T11:00:00+09:00',
    end_at: '2026-03-01T13:00:00+09:00'
  });
  assert.equal(context.searchAvailability_({ startAt: start, endAt: end })[0].unavailable_reason, '整備予定と重複');
});

test('availability search date-only inputs cover full days in Japan time', () => {
  const helpers = createClientHelperContext(['availabilityLocalDateTime', 'jstIso']);
  const toLocal = helpers.__test_availabilityLocalDateTime;
  const toIso = helpers.__test_jstIso;
  assert.equal(toLocal('2026-03-01', '', false), '2026-03-01T00:00');
  assert.equal(toLocal('2026-03-01', '', true), '2026-03-02T00:00');
  assert.equal(toIso(toLocal('2026-03-01', '', false)), '2026-02-28T15:00:00.000Z');
  assert.equal(toIso(toLocal('2026-03-01', '', true)), '2026-03-01T15:00:00.000Z');
  assert.equal(toLocal('2026-03-01', '09:30', true), '2026-03-01T09:30');
});

test('calendar reservations show status followed by the customer name', () => {
  const helpers = createClientHelperContext(['calendarReservationLabel']);
  const label = helpers.__test_calendarReservationLabel;
  assert.equal(label({ status: 'RESERVED', customer_name: '山田太郎' }), '予約：山田太郎');
  assert.equal(label({ status: 'RENTED', customer_name: '山田太郎' }), '貸出中：山田太郎');
  assert.equal(label({ status: 'RESERVED' }), '予約：名前未登録');
});

test('day calendar shows hour labels, event times, and separates overlapping events', async () => {
  const helpers = createClientHelperContext(['renderCalendar', 'state'], {
    apiListReservations: [
      {
        reservation_id: 'r1', status: 'RESERVED', customer_name: '予約A',
        scheduled_start: '2026-03-01T10:30:00+09:00',
        scheduled_end: '2026-03-01T11:30:00+09:00'
      },
      {
        reservation_id: 'r2', status: 'RESERVED', customer_name: '予約B',
        scheduled_start: '2026-03-01T10:45:00+09:00',
        scheduled_end: '2026-03-01T12:00:00+09:00'
      }
    ],
    apiListMaintenance: [{
      start_at: '2026-03-01T13:15:00+09:00',
      end_at: '2026-03-01T14:00:00+09:00',
      vehicle: { plate_number: '品川500あ1234' }
    }]
  });
  helpers.__test_state.calendarMode = 'day';
  helpers.__test_state.calendarDate = '2026-03-01';
  const html = await helpers.__test_renderCalendar();
  assert.equal((html.match(/class="calendar-time-label"/g) || []).length, 24);
  assert.doesNotMatch(html, /calendar-grid/);
  assert.match(html, /10:30–11:30/);
  assert.match(html, /10:45–12:00/);
  assert.match(html, /13:15–14:00/);
  assert.match(
    html,
    /top:588px;height:56px;left:calc\(0% \+ 2px\);width:calc\(50% - 4px\)/
  );
  assert.match(html, /data-action="calendar-reservation" data-id="r1"/);
});

test('day calendar clips overnight active rentals to the visible day', async () => {
  const helpers = createClientHelperContext(['renderCalendar', 'state'], {
    apiListReservations: [{
      reservation_id: 'r1', status: 'RENTED', customer_name: '貸出中',
      actual_start: '2026-02-28T22:00:00+09:00',
      actual_end: '',
      scheduled_start: '2026-02-28T22:00:00+09:00',
      scheduled_end: '2026-03-01T01:00:00+09:00'
    }],
    apiListMaintenance: []
  });
  helpers.__test_state.calendarMode = 'day';
  helpers.__test_state.calendarDate = '2026-03-01';
  const html = await helpers.__test_renderCalendar();
  assert.match(html, /00:00–24:00/);
  assert.match(html, /top:0px;height:1344px/);
});

test('dashboard includes the shared reservation calendar', async () => {
  const helpers = createClientHelperContext(['renderDashboard'], {
    apiGetDashboardData: { counts: {}, todayReservations: [], overdueRentals: [] },
    apiListReservations: [],
    apiListMaintenance: []
  });
  const html = await helpers.__test_renderDashboard();
  assert.match(html, /予約カレンダー/);
  assert.match(html, /class="calendar-grid/);
});

test('API date input requires a valid timezone-qualified ISO timestamp', () => {
  const context = createLvmsContext();
  assert.throws(
    () => context.parseIsoDateTime_('2026-03-01T10:00:00', '日時'),
    (error) => error.code === 'VALIDATION_ERROR'
  );
  assert.throws(
    () => context.parseIsoDateTime_('2026-02-30T10:00:00Z', '日時'),
    (error) => error.code === 'VALIDATION_ERROR'
  );
  assert.equal(
    context.parseIsoDateTime_('2026-03-01T10:00:00+09:00', '日時').toISOString(),
    '2026-03-01T01:00:00.000Z'
  );
});

test('authentication fails closed when Google does not expose an active-user email', () => {
  const context = createLvmsContext();
  context.readTable_ = () => {
    throw new Error('must not read staff records for blank identity');
  };
  assert.throws(
    () => context.resolveCurrentUser_(),
    (error) => error.code === 'AUTHENTICATION_REQUIRED'
  );
});

test('authenticated account maps to the server-side staff role and enforces minimum role', () => {
  const context = createLvmsContext();
  context.email = 'STAFF@example.com';
  context.readTable_ = () => [{
    staff_id: 's-1',
    email: 'staff@example.com',
    staff_name: 'Staff',
    role: 'STAFF',
    status: 'ACTIVE'
  }];
  const user = context.resolveCurrentUser_();
  assert.equal(user.staffId, 's-1');
  assert.equal(user.role, 'STAFF');
  assert.throws(
    () => context.assertAllowedRole_(user, 'MANAGER'),
    (error) => error.code === 'PERMISSION_DENIED'
  );
});

test('public test mode allows all APIs without Google identity', () => {
  const context = createLvmsContext();
  context.LVMS_PUBLIC_TEST_MODE = true;
  context.email = '';
  context.dashboardData_ = () => ({ counts: { vehicles: 1 } });
  context.listReservations_ = () => [{ reservation_id: 'r-1' }];
  context.createReservation_ = (actor) => ({ staff_id: actor.staffId });
  context.listUsers_ = () => [{ staff_id: 's-1' }];
  context.manageUser_ = (actor) => ({ actor_role: actor.role });
  context.generatePdf_ = () => ({ url: 'https://example.test/report.pdf' });

  const appContext = context.apiGetAppContext();
  assert.equal(appContext.success, true);
  assert.equal(appContext.data.user.role, 'ADMIN');
  assert.equal(appContext.data.user.accessMode, 'PUBLIC_TEST');
  assert.equal(appContext.data.user.name, '匿名テスト利用者');
  assert.equal(context.apiListReservations({}).success, true);

  const createResult = context.apiCreateReservation({});
  assert.equal(createResult.success, true);
  assert.equal(createResult.data.staff_id, 'PUBLIC_TEST');
  assert.equal(context.apiListUsers().success, true);
  assert.equal(context.apiManageUser({}).success, true);
  assert.equal(context.apiGeneratePdf({ report_type: 'RESERVATION_HISTORY' }).success, true);

  context.LVMS_PUBLIC_TEST_MODE = false;
  const disabledResult = context.apiGetAppContext();
  assert.equal(disabledResult.success, false);
  assert.equal(disabledResult.error.code, 'AUTHENTICATION_REQUIRED');
  const disabledWrite = context.apiCreateReservation({});
  assert.equal(disabledWrite.success, false);
  assert.equal(disabledWrite.error.code, 'AUTHENTICATION_REQUIRED');
});

test('reservation creation rechecks conflicts under the script lock', () => {
  const context = createLvmsContext();
  const tables = {
    Vehicles: [{ vehicle_id: 'v-1', status: 'ACTIVE' }],
    Reservations: [],
    Maintenance: []
  };
  let releases = 0;
  context.LockService = {
    getScriptLock() {
      return {
        tryLock() { return true; },
        releaseLock() { releases += 1; }
      };
    }
  };
  context.Utilities = { getUuid: () => 'reservation-id' };
  context.readTable_ = (name) => tables[name] || [];
  context.findRecordById_ = (name, field, id) =>
    tables[name].find((record) => String(record[field]) === String(id)) || null;
  context.insertRecord_ = (name, record) => tables[name].push(record);
  context.appendHistory_ = () => {};
  const actor = { staffId: 's-1' };
  const first = {
    vehicle_id: 'v-1',
    customer_number: 'C-1',
    customer_name: 'Customer',
    scheduled_start: '2026-03-01T10:00:00+09:00',
    scheduled_end: '2026-03-01T12:00:00+09:00',
    notes: ''
  };
  context.createReservation_(actor, first);
  assert.throws(
    () => context.createReservation_(actor, first),
    (error) => error.code === 'VEHICLE_ALREADY_RESERVED'
  );
  assert.equal(tables.Reservations.length, 1);
  assert.equal(releases, 2);
});

test('schema v1 migration adds return condition without changing existing rows and is repeatable', () => {
  const { context, sheets, reservationData } = createSetupContext();
  context.initializeLvmsSpreadsheet_();
  assert.equal(sheets.Reservations.rows[0][17], 'return_condition');
  assert.deepEqual(sheets.Reservations.rows[1].slice(0, 17), reservationData);
  assert.equal(sheets.Settings.rows[1][1], '2');

  context.initializeLvmsSpreadsheet_();
  assert.equal(sheets.Reservations.rows.length, 2);
  assert.equal(sheets.Reservations.rows[0][17], 'return_condition');
  assert.deepEqual(sheets.Reservations.rows[1].slice(0, 17), reservationData);
  assert.equal(sheets.Settings.rows[1][1], '2');
});

test('setup wrappers require the explicitly configured account and bootstrap once', () => {
  const { context, sheets } = createSetupContext();
  context.email = 'other@example.com';
  assert.throws(
    () => context.initializeLvmsSpreadsheet(),
    (error) => error.code === 'PERMISSION_DENIED'
  );
  assert.equal(sheets.Settings.rows[1][1], '1');

  context.email = 'admin@example.com';
  context.initializeLvmsSpreadsheet();
  context.bootstrapLvmsFirstAdmin();
  assert.equal(sheets.Users.rows[1][1], 'admin@example.com');
  assert.equal(sheets.Users.rows[1][3], 'ADMIN');
  assert.equal(sheets.History.rows.length, 2);
  assert.equal(context.scriptProperties.LVMS_SETUP_ADMIN_EMAIL, undefined);
  assert.throws(
    () => context.bootstrapLvmsFirstAdmin(),
    (error) => error.code === 'PERMISSION_DENIED'
  );
});
