const LVMS_TIME_ZONE = 'Asia/Tokyo';
const LVMS_ROLE_LEVEL = { STAFF: 1, MANAGER: 2, ADMIN: 3 };

function lvmsError_(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function assertLvms_(condition, code, message) {
  if (!condition) {
    throw lvmsError_(code, message);
  }
}

function requireObject_(value, name) {
  assertLvms_(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    'VALIDATION_ERROR',
    name + 'の形式が正しくありません。'
  );
  return value;
}

function requireText_(value, name, maxLength, required) {
  const text = value === null || value === undefined ? '' : String(value).trim();
  assertLvms_(
    (!required || text.length > 0) && text.length <= maxLength,
    'VALIDATION_ERROR',
    name + 'を確認してください。'
  );
  return text;
}

function parseIsoDateTime_(value, name) {
  const match = typeof value === 'string' &&
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  assertLvms_(
    match,
    'VALIDATION_ERROR',
    name + 'はタイムゾーンを含むISO 8601日時で指定してください。'
  );
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offsetHour = match[8] ? Number(match[9]) : 0;
  const offsetMinute = match[8] ? Number(match[10]) : 0;
  const calendarDate = new Date(0);
  calendarDate.setUTCHours(0, 0, 0, 0);
  calendarDate.setUTCFullYear(year, month - 1, day);
  assertLvms_(
    calendarDate.getUTCFullYear() === year &&
      calendarDate.getUTCMonth() === month - 1 &&
      calendarDate.getUTCDate() === day &&
      hour <= 23 && minute <= 59 && second <= 59 &&
      offsetHour <= 23 && offsetMinute <= 59,
    'VALIDATION_ERROR',
    name + 'が不正です。'
  );
  const date = new Date(value);
  assertLvms_(!Number.isNaN(date.getTime()), 'VALIDATION_ERROR', name + 'が不正です。');
  return date;
}

function parseDateOnly_(value, name, required) {
  if ((value === '' || value === null || value === undefined) && !required) {
    return '';
  }
  assertLvms_(
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
    'VALIDATION_ERROR',
    name + 'はYYYY-MM-DD形式で指定してください。'
  );
  const date = new Date(value + 'T00:00:00Z');
  assertLvms_(
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value,
    'VALIDATION_ERROR',
    name + 'が不正です。'
  );
  return value;
}

function dateValue_(value) {
  if (value === '' || value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toClientValue_(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(toClientValue_);
  }
  if (value && typeof value === 'object') {
    const result = {};
    Object.keys(value).forEach(function (key) {
      if (key !== '__rowNumber') {
        result[key] = toClientValue_(value[key]);
      }
    });
    return result;
  }
  return value === undefined ? null : value;
}

function toClientRecord_(record) {
  return toClientValue_(record);
}

function newId_() {
  return Utilities.getUuid();
}

function normalizeEmail_(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizePlateNumber_(value) {
  return String(value || '').replace(/[\s-]/g, '').toUpperCase();
}

function intervalOverlaps_(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

function toEpoch_(value, name) {
  const date = dateValue_(value);
  assertLvms_(date, 'VALIDATION_ERROR', name + 'が不正です。');
  return date.getTime();
}

function safeHistoryRecord_(record) {
  const privateFields = {
    customer_number: true,
    customer_name: true,
    email: true,
    notes: true,
    vendor: true
  };
  const result = {};
  Object.keys(record || {}).forEach(function (key) {
    if (!privateFields[key]) {
      result[key] = record[key];
    }
  });
  return result;
}

function escapeHtml_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTime_(value) {
  const date = dateValue_(value);
  return date
    ? Utilities.formatDate(date, LVMS_TIME_ZONE, 'yyyy/MM/dd HH:mm')
    : '';
}

function assertAllowedRole_(user, minimumRole) {
  const actual = LVMS_ROLE_LEVEL[user.role] || 0;
  const required = LVMS_ROLE_LEVEL[minimumRole] || Number.MAX_SAFE_INTEGER;
  assertLvms_(
    actual >= required,
    'PERMISSION_DENIED',
    'この操作を行う権限がありません。'
  );
}
