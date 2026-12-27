# API設計

## 呼び出し方式

フロントエンドは`google.script.run`の成功・失敗ハンドラーを使い、GASの公開API入口を非同期で呼び出す。サービス・リポジトリ関数をクライアントから直接公開しない。公開関数名には`api`等の一貫した接頭辞を付け、内部関数は公開エントリーポイントと区別する。

## 共通応答

```javascript
// 成功
{ success: true, data: {}, message: "処理が完了しました" }

// 失敗
{
  success: false,
  data: null,
  error: { code: "VALIDATION_ERROR", message: "入力内容を確認してください" }
}
```

日時はISO 8601文字列を受け取り、サーバー側で妥当性と開始・終了順を検証する。空き検索画面では日付を必須、時刻を任意とし、未入力の場合は貸出日の0:00から返却日の翌日0:00までを検索する。画面が送ったスタッフID・ロールを認証根拠として扱わない。予期しない内部エラーはログに記録し、利用者には内部情報を含まない応答を返す。

## API一覧案

| API | 主な入力 | 権限 | 説明 |
|---|---|---|---|
| `apiGetAppContext` | なし | `STAFF`以上 | 表示名、権限、画面用設定を返す |
| `apiSearchAvailability` | `startAt`, `endAt`, 任意の車両検索条件 | `STAFF`以上 | 指定期間の空き・対象外車両を検索 |
| `apiListVehicles` / `apiGetVehicle` | 検索条件／`vehicleId` | `STAFF`以上 | 車両情報を取得 |
| `apiCreateVehicle` / `apiUpdateVehicle` | 車両項目 | `MANAGER`以上 | 車両を登録・更新 |
| `apiSetVehicleStatus` | `vehicleId`, 状態 | `MANAGER`以上 | 停止・整備等へ状態変更 |
| `apiListReservations` / `apiGetReservation` | 検索条件／`reservationId` | `STAFF`以上 | 予約一覧・詳細 |
| `apiCreateReservation` | 車両、顧客情報、予定日時、備考 | `STAFF`以上 | ロック後に再検証して予約作成 |
| `apiUpdateReservation` / `apiCancelReservation` | `reservationId`, 更新内容 | 許可されたスタッフ | 変更・取消。変更は再度競合検査 |
| `apiStartRental` | `reservationId`, 実貸出日時、走行距離 | `STAFF`以上 | 貸出を開始 |
| `apiReturnVehicle` | 予約ID、実返却日時、距離、車両状態 | `STAFF`以上 | 返却・状態記録、必要時に車両停止 |
| `apiListMaintenance` | 期間・車両条件 | `STAFF`以上 | 整備予定を取得 |
| `apiCreateMaintenance` / `apiUpdateMaintenance` | 整備情報 | `MANAGER`以上 | 競合を検査し整備を登録・更新 |
| `apiStartMaintenance` / `apiCompleteMaintenance` / `apiCancelMaintenance` | `maintenanceId`, 完了日時等 | `MANAGER`以上 | 整備の状態遷移 |
| `apiGeneratePdf` | 帳票種別、検索条件 | `STAFF`以上。履歴帳票は`MANAGER`以上 | PDF生成・Drive保存情報を返す |
| `apiSetPdfFolder` | DriveフォルダーID | `ADMIN`のみ | PDF保存先を設定 |
| `apiManageUser` | 対象スタッフ・変更内容 | `ADMIN`のみ | スタッフ状態・ロールの管理 |

公開APIは`src/Api.js`に実装し、各APIはサーバー側で利用者・ロールを再解決する。APIはすべて共通応答形式を返し、内部サービス・リポジトリ関数は末尾`_`でクライアントから隠す。`apiGeneratePdf`の予約・貸出履歴帳票は顧客情報を含むためMANAGER以上に制限し、貸出確認書と車両一覧はSTAFF以上に許可する。

`initializeLvmsSpreadsheet`と`bootstrapLvmsFirstAdmin`は運用用のエディタ実行関数であり、通常APIではない。両関数は`LVMS_SETUP_ADMIN_EMAIL` Script Propertyと実行ユーザーのメール一致を要求し、初期管理者登録後に当該プロパティを削除する。内部実装は末尾`_`でクライアントから隠す。

## エラーコード

| コード | 用途 |
|---|---|
| `VALIDATION_ERROR` | 入力値・日時・状態遷移が不正 |
| `AUTHENTICATION_REQUIRED` | 認証できない、ユーザー識別情報を取得できない |
| `PERMISSION_DENIED` | 操作権限がない |
| `VEHICLE_NOT_FOUND` | 車両が存在しない、または選択不可 |
| `VEHICLE_UNAVAILABLE` | 車両が停止・整備・削除状態 |
| `VEHICLE_ALREADY_RESERVED` | 予約期間が重複 |
| `MAINTENANCE_CONFLICT` | 予約または整備期間が重複 |
| `LOCK_TIMEOUT` | 競合制御ロックを期限内に取得できない |
| `DUPLICATE_REQUEST` | 同一操作の重複送信を検出 |
| `SYSTEM_ERROR` | 利用者に詳細を開示しない予期しない障害 |
| `CONFIGURATION_ERROR` | PDF保存先など必須設定が未完了 |

## 予約作成のサーバー処理順

1. 認証済み利用者を解決し、ロールを確認する。
2. 入力形式・日時範囲・顧客項目を検証する。
3. ロックを取得する。
4. 最新の車両・予約・整備データを読み込む。
5. 車両状態、予約重複、整備重複を再検証する。
6. 予約と操作履歴を保存する。
7. `finally`でロックを解放する。
8. 成功・失敗を共通形式で返す。

予約変更、整備登録、貸出開始、返却、停止状態への変更も、データ間の整合性が変化するため個別に同等の検証を設計する。
