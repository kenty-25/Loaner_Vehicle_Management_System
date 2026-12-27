function apiCall_(minimumRole, handler, successMessage, allowPublicReviewRead) {
  try {
    assertLvms_(
      !LVMS_PUBLIC_REVIEW_MODE || allowPublicReviewRead === true,
      'REVIEW_READ_ONLY',
      'レビュー用の閲覧専用モードではこの操作を利用できません。'
    );
    const publicReviewRead = LVMS_PUBLIC_REVIEW_MODE && allowPublicReviewRead === true;
    const actor = publicReviewRead
      ? { staffId: '', email: '', name: 'レビュー閲覧者', role: 'REVIEW' }
      : resolveCurrentUser_();
    if (!publicReviewRead) {
      assertAllowedRole_(actor, minimumRole);
    }
    const data = handler(actor);
    return {
      success: true,
      data: toClientValue_(data),
      message: successMessage || '処理が完了しました。'
    };
  } catch (error) {
    const code = error && error.code ? error.code : 'SYSTEM_ERROR';
    const message = code === 'SYSTEM_ERROR'
      ? 'システムエラーが発生しました。管理者へ連絡してください。'
      : String(error.message || '処理に失敗しました。');
    if (code === 'SYSTEM_ERROR') {
      console.error(error && error.stack ? error.stack : String(error));
    }
    return {
      success: false,
      data: null,
      error: { code: code, message: message }
    };
  }
}

function apiGetAppContext() {
  return apiCall_('STAFF', function (actor) {
    return {
      user: actor,
      counts: dashboardData_().counts
    };
  }, null, true);
}

function apiGetDashboardData() {
  return apiCall_('STAFF', function () {
    return dashboardData_();
  }, null, true);
}

function apiListVehicles(filter) {
  return apiCall_('STAFF', function (actor) {
    const options = filter || {};
    if (options.includeDeleted === true) {
      assertAllowedRole_(actor, 'MANAGER');
    }
    return listVehicles_(options);
  }, null, true);
}

function apiCreateVehicle(data) {
  return apiCall_('MANAGER', function (actor) {
    return createVehicle_(actor, data);
  }, '車両を登録しました。');
}

function apiUpdateVehicle(data) {
  return apiCall_('MANAGER', function (actor) {
    return updateVehicle_(actor, data);
  }, '車両情報を更新しました。');
}

function apiSetVehicleStatus(data) {
  return apiCall_('MANAGER', function (actor) {
    return setVehicleStatus_(actor, data);
  }, '車両状態を更新しました。');
}

function apiSearchAvailability(data) {
  return apiCall_('STAFF', function () {
    return searchAvailability_(data);
  }, null, true);
}

function apiListReservations(filter) {
  return apiCall_('STAFF', function () {
    return listReservations_(filter || {});
  }, null, true);
}

function apiGetReservation(data) {
  return apiCall_('STAFF', function () {
    const input = requireObject_(data, '予約検索条件');
    const reservationId = requireText_(input.reservation_id, '予約ID', 100, true);
    const reservation = findRecordById_('Reservations', 'reservation_id', reservationId);
    assertLvms_(reservation && !reservation.deleted_at, 'VALIDATION_ERROR', '予約が見つかりません。');
    const result = {};
    Object.keys(reservation).forEach(function (key) {
      if (key !== '__rowNumber') {
        result[key] = reservation[key];
      }
    });
    const vehicle = findRecordById_('Vehicles', 'vehicle_id', reservation.vehicle_id);
    result.vehicle = vehicle ? {
      vehicle_id: vehicle.vehicle_id,
      plate_number: vehicle.plate_number,
      vehicle_name: vehicle.vehicle_name
    } : null;
    return toClientRecord_(result);
  }, null, true);
}

function apiCreateReservation(data) {
  return apiCall_('STAFF', function (actor) {
    return createReservation_(actor, data);
  }, '予約を登録しました。');
}

function apiUpdateReservation(data) {
  return apiCall_('STAFF', function (actor) {
    return updateReservation_(actor, data);
  }, '予約を更新しました。');
}

function apiCancelReservation(data) {
  return apiCall_('STAFF', function (actor) {
    return cancelReservation_(actor, data);
  }, '予約を取り消しました。');
}

function apiStartRental(data) {
  return apiCall_('STAFF', function (actor) {
    return startRental_(actor, data);
  }, '貸出を開始しました。');
}

function apiReturnVehicle(data) {
  return apiCall_('STAFF', function (actor) {
    return returnVehicle_(actor, data);
  }, '返却を登録しました。');
}

function apiListMaintenance(filter) {
  return apiCall_('STAFF', function () {
    return listMaintenance_(filter || {});
  }, null, true);
}

function apiCreateMaintenance(data) {
  return apiCall_('MANAGER', function (actor) {
    return createMaintenance_(actor, data);
  }, '整備を登録しました。');
}

function apiUpdateMaintenance(data) {
  return apiCall_('MANAGER', function (actor) {
    return updateMaintenance_(actor, data);
  }, '整備予定を更新しました。');
}

function apiStartMaintenance(data) {
  return apiCall_('MANAGER', function (actor) {
    return startMaintenance_(actor, data);
  }, '整備を開始しました。');
}

function apiCompleteMaintenance(data) {
  return apiCall_('MANAGER', function (actor) {
    return completeMaintenance_(actor, data);
  }, '整備を完了しました。');
}

function apiCancelMaintenance(data) {
  return apiCall_('MANAGER', function (actor) {
    return cancelMaintenance_(actor, data);
  }, '整備予定を取り消しました。');
}

function apiGeneratePdf(data) {
  return apiCall_('STAFF', function (actor) {
    const input = requireObject_(data, '帳票条件');
    if (input.report_type === 'RESERVATION_HISTORY') {
      assertAllowedRole_(actor, 'MANAGER');
    }
    return generatePdf_(data);
  }, 'PDFを作成しました。');
}

function apiSetPdfFolder(data) {
  return apiCall_('ADMIN', function (actor) {
    return setPdfFolder_(actor, data);
  }, 'PDF保存先を設定しました。');
}

function apiListUsers() {
  return apiCall_('ADMIN', function () {
    return listUsers_();
  });
}

function apiManageUser(data) {
  return apiCall_('ADMIN', function (actor) {
    return manageUser_(actor, data);
  }, 'スタッフ情報を保存しました。');
}
