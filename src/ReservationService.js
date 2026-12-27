function reservationWindow_(reservation) {
  const status = String(reservation.status);
  if (status === 'CANCELLED' || reservation.deleted_at) {
    return null;
  }
  let startValue;
  let endValue;
  if (status === 'RENTED') {
    startValue = reservation.actual_start || reservation.scheduled_start;
    endValue = reservation.actual_end || null;
  } else if (status === 'RETURNED') {
    startValue = reservation.actual_start || reservation.scheduled_start;
    endValue = reservation.actual_end || reservation.scheduled_end;
  } else {
    startValue = reservation.scheduled_start;
    endValue = reservation.scheduled_end;
  }
  const start = dateValue_(startValue);
  const end = dateValue_(endValue);
  if (!start) {
    return null;
  }
  return {
    start: start.getTime(),
    end: end ? end.getTime() : Number.POSITIVE_INFINITY
  };
}

function maintenanceWindow_(maintenance) {
  if (['SCHEDULED', 'IN_PROGRESS'].indexOf(String(maintenance.status)) === -1) {
    return null;
  }
  const start = dateValue_(maintenance.start_at);
  const end = dateValue_(maintenance.end_at);
  return start && end
    ? { start: start.getTime(), end: end.getTime() }
    : null;
}

function findReservationConflicts_(vehicleId, start, end, excludeId) {
  return readTable_('Reservations').filter(function (reservation) {
    if (String(reservation.vehicle_id) !== String(vehicleId) ||
        String(reservation.reservation_id) === String(excludeId || '')) {
      return false;
    }
    const window = reservationWindow_(reservation);
    return window && intervalOverlaps_(start, end, window.start, window.end);
  });
}

function findMaintenanceConflicts_(vehicleId, start, end, excludeId) {
  return readTable_('Maintenance').filter(function (maintenance) {
    if (String(maintenance.vehicle_id) !== String(vehicleId) ||
        String(maintenance.maintenance_id) === String(excludeId || '')) {
      return false;
    }
    const window = maintenanceWindow_(maintenance);
    return window && intervalOverlaps_(start, end, window.start, window.end);
  });
}

function assertVehicleAvailable_(vehicleId, start, end, excludeReservationId) {
  const vehicle = findRecordById_('Vehicles', 'vehicle_id', vehicleId);
  assertLvms_(
    vehicle && !vehicle.deleted_at && String(vehicle.status) === 'ACTIVE',
    vehicle ? 'VEHICLE_UNAVAILABLE' : 'VEHICLE_NOT_FOUND',
    vehicle ? 'この車両は現在利用できません。' : '車両が見つかりません。'
  );
  assertLvms_(
    findReservationConflicts_(vehicleId, start, end, excludeReservationId).length === 0,
    'VEHICLE_ALREADY_RESERVED',
    '指定期間に重複する予約または貸出があります。空き状況を再検索してください。'
  );
  assertLvms_(
    findMaintenanceConflicts_(vehicleId, start, end).length === 0,
    'VEHICLE_UNAVAILABLE',
    '指定期間に整備予定があります。'
  );
  return vehicle;
}

function searchAvailability_(input) {
  const data = requireObject_(input, '検索条件');
  const start = parseIsoDateTime_(data.startAt, '貸出日時').getTime();
  const end = parseIsoDateTime_(data.endAt, '返却日時').getTime();
  assertLvms_(start < end, 'VALIDATION_ERROR', '返却日時は貸出日時より後にしてください。');
  const query = String(data.query || '').trim().toLowerCase();
  const reservations = readTable_('Reservations');
  const maintenance = readTable_('Maintenance');
  return readTable_('Vehicles').filter(function (vehicle) {
    return String(vehicle.status) !== 'DELETED' && !vehicle.deleted_at;
  }).filter(function (vehicle) {
    return !query || [
      vehicle.plate_number, vehicle.vehicle_name, vehicle.vehicle_type,
      vehicle.maker, vehicle.model
    ].some(function (value) {
      return String(value || '').toLowerCase().indexOf(query) !== -1;
    });
  }).map(function (vehicle) {
    let reason = '';
    if (String(vehicle.status) !== 'ACTIVE') {
      reason = String(vehicle.status) === 'STOPPED'
        ? '利用停止中'
        : String(vehicle.status) === 'MAINTENANCE'
          ? '整備中'
          : '利用不可';
    } else {
      const reservationConflict = reservations.some(function (reservation) {
        if (String(reservation.vehicle_id) !== String(vehicle.vehicle_id)) {
          return false;
        }
        const window = reservationWindow_(reservation);
        return window && intervalOverlaps_(start, end, window.start, window.end);
      });
      const maintenanceConflict = maintenance.some(function (item) {
        if (String(item.vehicle_id) !== String(vehicle.vehicle_id)) {
          return false;
        }
        const window = maintenanceWindow_(item);
        return window && intervalOverlaps_(start, end, window.start, window.end);
      });
      reason = reservationConflict
        ? '予約または貸出と重複'
        : maintenanceConflict
          ? '整備予定と重複'
          : '';
    }
    const result = {};
    Object.keys(vehicle).forEach(function (key) {
      if (key !== '__rowNumber') {
        result[key] = vehicle[key];
      }
    });
    result.available = !reason;
    result.unavailable_reason = reason;
    return toClientRecord_(result);
  });
}

function listReservations_(filter) {
  const options = filter || {};
  const from = options.startAt ? parseIsoDateTime_(options.startAt, '開始日時').getTime() : null;
  const to = options.endAt ? parseIsoDateTime_(options.endAt, '終了日時').getTime() : null;
  if (from !== null && to !== null) {
    assertLvms_(from < to, 'VALIDATION_ERROR', '期間の指定を確認してください。');
  }
  const statusFilter = String(options.status || '');
  const query = String(options.query || '').trim().toLowerCase();
  const vehicles = {};
  readTable_('Vehicles').forEach(function (vehicle) {
    vehicles[String(vehicle.vehicle_id)] = vehicle;
  });
  return readTable_('Reservations').filter(function (reservation) {
    if (reservation.deleted_at) {
      return false;
    }
    if (statusFilter && String(reservation.status) !== statusFilter) {
      return false;
    }
    const window = reservationWindow_(reservation);
    if (from !== null && window && window.end <= from) {
      return false;
    }
    if (to !== null && window && window.start >= to) {
      return false;
    }
    if (query) {
      const vehicle = vehicles[String(reservation.vehicle_id)] || {};
      const match = [
        reservation.customer_number, reservation.customer_name,
        vehicle.plate_number, vehicle.vehicle_name
      ].some(function (value) {
        return String(value || '').toLowerCase().indexOf(query) !== -1;
      });
      if (!match) {
        return false;
      }
    }
    const result = {};
    Object.keys(reservation).forEach(function (key) {
      if (key !== '__rowNumber') {
        result[key] = reservation[key];
      }
    });
    result.vehicle = vehicles[String(reservation.vehicle_id)] || null;
    return result;
  }).map(toClientRecord_);
}

function createReservation_(actor, input) {
  const data = requireObject_(input, '予約情報');
  const vehicleId = requireText_(data.vehicle_id, '車両', 100, true);
  const customerNumber = requireText_(data.customer_number, '顧客番号', 80, true);
  const customerName = requireText_(data.customer_name, '顧客名', 120, true);
  const start = parseIsoDateTime_(data.scheduled_start, '貸出日時');
  const end = parseIsoDateTime_(data.scheduled_end, '返却日時');
  assertLvms_(start < end, 'VALIDATION_ERROR', '返却日時は貸出日時より後にしてください。');
  const notes = requireText_(data.notes, '備考', 1000, false);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    assertVehicleAvailable_(vehicleId, start.getTime(), end.getTime(), '');
    const now = new Date();
    const record = {
      reservation_id: newId_(),
      vehicle_id: vehicleId,
      customer_number: customerNumber,
      customer_name: customerName,
      status: 'RESERVED',
      scheduled_start: start,
      scheduled_end: end,
      actual_start: '',
      actual_end: '',
      mileage_start: '',
      mileage_end: '',
      staff_id: actor.staffId,
      return_staff_id: '',
      notes: notes,
      created_at: now,
      updated_at: now,
      deleted_at: '',
      return_condition: ''
    };
    insertRecord_('Reservations', record);
    appendHistory_(actor, 'RESERVATION_CREATED', 'RESERVATION', record.reservation_id, null, record);
    return toClientRecord_(record);
  } finally {
    lock.releaseLock();
  }
}

function updateReservation_(actor, input) {
  const data = requireObject_(input, '予約情報');
  const reservationId = requireText_(data.reservation_id, '予約ID', 100, true);
  const vehicleId = requireText_(data.vehicle_id, '車両', 100, true);
  const customerNumber = requireText_(data.customer_number, '顧客番号', 80, true);
  const customerName = requireText_(data.customer_name, '顧客名', 120, true);
  const start = parseIsoDateTime_(data.scheduled_start, '貸出日時');
  const end = parseIsoDateTime_(data.scheduled_end, '返却日時');
  assertLvms_(start < end, 'VALIDATION_ERROR', '返却日時は貸出日時より後にしてください。');
  const notes = requireText_(data.notes, '備考', 1000, false);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Reservations', 'reservation_id', reservationId);
    assertLvms_(
      current && String(current.status) === 'RESERVED' && !current.deleted_at,
      'VALIDATION_ERROR',
      '変更できる予約が見つかりません。'
    );
    assertVehicleAvailable_(vehicleId, start.getTime(), end.getTime(), reservationId);
    const updates = {
      vehicle_id: vehicleId,
      customer_number: customerNumber,
      customer_name: customerName,
      scheduled_start: start,
      scheduled_end: end,
      notes: notes,
      updated_at: new Date()
    };
    const updated = updateRecord_('Reservations', 'reservation_id', reservationId, updates);
    appendHistory_(actor, 'RESERVATION_UPDATED', 'RESERVATION', reservationId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}

function cancelReservation_(actor, input) {
  const data = requireObject_(input, '予約情報');
  const reservationId = requireText_(data.reservation_id, '予約ID', 100, true);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Reservations', 'reservation_id', reservationId);
    assertLvms_(
      current && String(current.status) === 'RESERVED' && !current.deleted_at,
      'VALIDATION_ERROR',
      '取消できる予約が見つかりません。'
    );
    const updated = updateRecord_('Reservations', 'reservation_id', reservationId, {
      status: 'CANCELLED',
      updated_at: new Date()
    });
    appendHistory_(actor, 'RESERVATION_CANCELLED', 'RESERVATION', reservationId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}

function startRental_(actor, input) {
  const data = requireObject_(input, '貸出情報');
  const reservationId = requireText_(data.reservation_id, '予約ID', 100, true);
  const actualStart = data.actual_start
    ? parseIsoDateTime_(data.actual_start, '実貸出日時')
    : new Date();
  const mileage = parseMileage_(data.mileage_start, '貸出時走行距離', false);
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Reservations', 'reservation_id', reservationId);
    assertLvms_(
      current && String(current.status) === 'RESERVED' && !current.deleted_at,
      'VALIDATION_ERROR',
      '貸出開始できる予約が見つかりません。'
    );
    const scheduledEnd = dateValue_(current.scheduled_end);
    assertLvms_(
      scheduledEnd && actualStart < scheduledEnd,
      'VALIDATION_ERROR',
      '実貸出日時は予定返却日時より前である必要があります。'
    );
    assertVehicleAvailable_(
      String(current.vehicle_id),
      actualStart.getTime(),
      scheduledEnd.getTime(),
      reservationId
    );
    const updated = updateRecord_('Reservations', 'reservation_id', reservationId, {
      status: 'RENTED',
      actual_start: actualStart,
      mileage_start: mileage,
      updated_at: new Date()
    });
    appendHistory_(actor, 'RENTAL_STARTED', 'RESERVATION', reservationId, current, updated);
    return toClientRecord_(updated);
  } finally {
    lock.releaseLock();
  }
}

function returnVehicle_(actor, input) {
  const data = requireObject_(input, '返却情報');
  const reservationId = requireText_(data.reservation_id, '予約ID', 100, true);
  const actualEnd = data.actual_end
    ? parseIsoDateTime_(data.actual_end, '実返却日時')
    : new Date();
  const mileageEnd = parseMileage_(data.mileage_end, '返却時走行距離', false);
  const condition = requireText_(data.return_condition, '返却時の状態', 40, true);
  const returnNotes = requireText_(data.return_notes, '返却時の申し送り', 500, false);
  assertLvms_(
    ['GOOD', 'DAMAGE', 'MAINTENANCE_REQUIRED'].indexOf(condition) !== -1,
    'VALIDATION_ERROR',
    '返却時の状態を選択してください。'
  );
  const lock = LockService.getScriptLock();
  assertLvms_(lock.tryLock(10000), 'LOCK_TIMEOUT', '処理が混み合っています。再度お試しください。');

  try {
    const current = findRecordById_('Reservations', 'reservation_id', reservationId);
    assertLvms_(
      current && String(current.status) === 'RENTED' && !current.deleted_at,
      'VALIDATION_ERROR',
      '返却処理できる貸出が見つかりません。'
    );
    const actualStart = dateValue_(current.actual_start);
    assertLvms_(
      actualStart && actualEnd > actualStart,
      'VALIDATION_ERROR',
      '実返却日時は実貸出日時より後である必要があります。'
    );
    const startMileage = current.mileage_start === '' || current.mileage_start === null
      ? null
      : Number(current.mileage_start);
    assertLvms_(
      mileageEnd === '' || startMileage === null || Number(mileageEnd) >= startMileage,
      'VALIDATION_ERROR',
      '返却時走行距離は貸出時走行距離以上にしてください。'
    );
    const reservationConflicts = findReservationConflicts_(
      String(current.vehicle_id),
      actualStart.getTime(),
      actualEnd.getTime(),
      reservationId
    );
    const maintenanceConflicts = findMaintenanceConflicts_(
      String(current.vehicle_id),
      actualStart.getTime(),
      actualEnd.getTime(),
      ''
    );
    const vehicle = condition !== 'GOOD'
      ? findRecordById_('Vehicles', 'vehicle_id', current.vehicle_id)
      : null;
    if (condition !== 'GOOD') {
      assertLvms_(vehicle, 'VEHICLE_NOT_FOUND', '車両が見つかりません。');
      const stoppedVehicle = updateRecord_('Vehicles', 'vehicle_id', current.vehicle_id, {
        status: 'STOPPED',
        updated_at: new Date(),
        notes: returnNotes
          ? [String(vehicle.notes || ''), '返却時停止: ' + returnNotes].filter(Boolean).join('\n')
          : vehicle.notes
      });
      appendHistory_(
        actor,
        'VEHICLE_STOPPED_AFTER_RETURN',
        'VEHICLE',
        current.vehicle_id,
        vehicle,
        stoppedVehicle
      );
    }
    const updates = {
      status: 'RETURNED',
      actual_end: actualEnd,
      mileage_end: mileageEnd,
      return_staff_id: actor.staffId,
      return_condition: condition,
      updated_at: new Date()
    };
    if (returnNotes) {
      updates.notes = [String(current.notes || ''), '返却時: ' + returnNotes]
        .filter(Boolean).join('\n');
    }
    const updated = updateRecord_('Reservations', 'reservation_id', reservationId, updates);
    appendHistory_(actor, 'VEHICLE_RETURNED', 'RESERVATION', reservationId, current, updated);
    return {
      reservation: toClientRecord_(updated),
      conflictWarning: reservationConflicts.length > 0 || maintenanceConflicts.length > 0
    };
  } finally {
    lock.releaseLock();
  }
}

function parseMileage_(value, name, required) {
  if ((value === '' || value === null || value === undefined) && !required) {
    return '';
  }
  const mileage = Number(value);
  assertLvms_(
    Number.isFinite(mileage) && mileage >= 0,
    'VALIDATION_ERROR',
    name + 'を0以上の数値で入力してください。'
  );
  return mileage;
}

function dashboardData_() {
  const vehicles = readTable_('Vehicles').filter(function (vehicle) {
    return String(vehicle.status) !== 'DELETED' && !vehicle.deleted_at;
  });
  const reservations = readTable_('Reservations').filter(function (reservation) {
    return !reservation.deleted_at && String(reservation.status) !== 'CANCELLED';
  });
  const maintenance = readTable_('Maintenance');
  const today = Utilities.formatDate(new Date(), LVMS_TIME_ZONE, 'yyyy-MM-dd');
  const todayReservations = reservations.filter(function (reservation) {
    const start = dateValue_(reservation.scheduled_start);
    const end = dateValue_(reservation.scheduled_end);
    return (start && Utilities.formatDate(start, LVMS_TIME_ZONE, 'yyyy-MM-dd') === today) ||
      (end && Utilities.formatDate(end, LVMS_TIME_ZONE, 'yyyy-MM-dd') === today);
  });
  const activeRentals = reservations.filter(function (reservation) {
    return String(reservation.status) === 'RENTED';
  });
  const upcomingMaintenance = maintenance.filter(function (item) {
    return String(item.status) === 'SCHEDULED' || String(item.status) === 'IN_PROGRESS';
  }).sort(function (a, b) {
    return toEpoch_(a.start_at, '整備開始日時') - toEpoch_(b.start_at, '整備開始日時');
  }).slice(0, 8);
  const overdueRentals = activeRentals.filter(function (reservation) {
    const end = dateValue_(reservation.scheduled_end);
    return end && end.getTime() < Date.now();
  });
  const vehiclesById = {};
  vehicles.forEach(function (vehicle) {
    vehiclesById[String(vehicle.vehicle_id)] = {
      vehicle_id: vehicle.vehicle_id,
      plate_number: vehicle.plate_number,
      vehicle_name: vehicle.vehicle_name
    };
  });
  function withVehicle(reservation) {
    const result = {};
    Object.keys(reservation).forEach(function (key) {
      if (key !== '__rowNumber') {
        result[key] = reservation[key];
      }
    });
    result.vehicle = vehiclesById[String(reservation.vehicle_id)] || null;
    return result;
  }
  return toClientRecord_({
    counts: {
      vehicles: vehicles.length,
      availableVehicles: vehicles.filter(function (vehicle) {
        return String(vehicle.status) === 'ACTIVE';
      }).length,
      rentals: activeRentals.length,
      todayReservations: todayReservations.length,
      overdueRentals: overdueRentals.length
    },
    todayReservations: todayReservations.slice(0, 12).map(withVehicle),
    activeRentals: activeRentals.slice(0, 12).map(withVehicle),
    overdueRentals: overdueRentals.slice(0, 8).map(withVehicle),
    upcomingMaintenance: upcomingMaintenance
  });
}
