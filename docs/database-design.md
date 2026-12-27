# データベース設計

## 初期化・移行状況

指定Spreadsheetには`Vehicles`、`Reservations`、`Maintenance`、`Users`、`History`、`Settings`の6シートがあり、初期化時点の`schema_version`は1だった。エディタから実行する`initializeLvmsSpreadsheet`は既存データを上書きせず、v1からv2への明示的な移行を行う。コード上の移行はReservations末尾に`return_condition`列を追加し、設定バージョンを2へ更新する。列の不一致・未知の値があれば書き換えず停止する。

セットアップ関数はScript Property`LVMS_SETUP_ADMIN_EMAIL`の値と実行ユーザーのメールが一致しない限り拒否する。v1からv2への移行と再実行の冪等性はモックSpreadsheetを使う単体テストで確認する。実Spreadsheetへの移行は、GAS同期後に承認済み管理者がエディタから実行し、実行結果を確認する。

現行コードのスキーマバージョンは2。業務データ・サンプル車両・顧客マスタは作成しない。

## 共通ルール

- Spreadsheet内のシートをテーブルとして扱う。シート名と列順をスキーマとして管理する。
- 主キーはUUID等の一意IDをアプリケーションで生成し、シート行番号を恒久IDにしない。
- 外部キーは保存時に存在・状態を検証する。
- 日時はAsia/Tokyoを業務タイムゾーンとし、API境界ではISO 8601文字列を使う。シート内の保存形式を実装前に固定する。
- 論理削除を使い、予約・車両の参照履歴を壊さない。
- 初期化は再実行可能（冪等）とし、既存データや列を無断で上書き・削除しない。
- `Settings`でスキーマバージョンを管理し、バージョン変更はレビュー可能な移行処理として行う。
- 複数行は可能な範囲で一括読み書きする。行番号は検索後の一時的な更新位置としてのみ使う。

## シート定義

### Vehicles

| 列 | 内容 |
|---|---|
| `vehicle_id` | 主キー |
| `plate_number` | 登録番号。正規化した重複チェック対象 |
| `vehicle_name` | 車名（プリウス、ノートなど） |
| `vehicle_type` | 車両区分（軽自動車、ミニバンなど）。画面では選択式 |
| `maker`, `model`, `color` | メーカー、型式、色 |
| `status` | `ACTIVE`, `STOPPED`, `MAINTENANCE`, `DELETED` |
| `inspection_date` | 車検・点検期限 |
| `notes` | 車両に関する備考 |
| `created_at`, `updated_at`, `deleted_at` | 作成・更新・論理削除日時 |

### Reservations

| 列 | 内容 |
|---|---|
| `reservation_id` | 主キー |
| `vehicle_id` | Vehiclesへの参照 |
| `customer_number`, `customer_name` | 予約ごとに入力。顧客マスタは作成しない |
| `status` | `RESERVED`, `RENTED`, `RETURNED`, `CANCELLED` |
| `scheduled_start`, `scheduled_end` | 予定貸出・返却日時 |
| `actual_start`, `actual_end` | 実貸出・返却日時 |
| `mileage_start`, `mileage_end` | 貸出・返却時の走行距離 |
| `staff_id`, `return_staff_id` | 受付・返却を担当したスタッフ |
| `notes` | 予約上の備考 |
| `created_at`, `updated_at`, `deleted_at` | 作成・更新・論理削除日時 |
| `return_condition` | 返却時状態（`GOOD`, `DAMAGE`, `MAINTENANCE_REQUIRED`）。schema v2で追加 |

### Maintenance

| 列 | 内容 |
|---|---|
| `maintenance_id` | 主キー |
| `vehicle_id` | Vehiclesへの参照 |
| `maintenance_type`, `title` | 整備種別・内容 |
| `start_at`, `end_at` | 整備予定期間 |
| `actual_end` | 整備完了日時 |
| `status` | `SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` |
| `vendor`, `cost`, `notes` | 業者・費用・備考 |
| `staff_id`, `created_at` | 登録担当・作成日時 |

整備の実開始時刻が必要かは運用確認後に決定する。予定期間と実績を混在させない。

### Users

| 列 | 内容 |
|---|---|
| `staff_id` | 主キー |
| `email` | 認証済みユーザーとの照合値 |
| `staff_name` | 表示名 |
| `role` | `ADMIN`, `MANAGER`, `STAFF` |
| `status` | `ACTIVE`, `DISABLED` |
| `created_at` | 作成日時 |

### History

| 列 | 内容 |
|---|---|
| `history_id` | 主キー |
| `staff_id` | 操作者 |
| `action` | 操作種別 |
| `target_type`, `target_id` | 対象種別・対象ID |
| `old_value`, `new_value` | 必要な変更情報。構造化JSON文字列を想定 |
| `created_at` | 操作日時 |

履歴に顧客名・顧客番号などの個人情報を重複保存しない。必要最小限の変更項目に絞り、閲覧権限と保持期間を定義する。

### Settings

キー・値・更新日時を持つ設定表として扱う。初期候補はスキーマバージョン、DriveのPDF保存フォルダーID、表示・運用設定。秘密情報や資格情報をシートに保存しない。機密性のある設定が必要な場合はScript Properties等の適切な保管先を別途選ぶ。

## インデックス相当の検索方針

Spreadsheetには一般的なDBインデックスがない。予約・整備件数が増えた場合に毎回全セルを逐次読みする設計は避け、必要範囲の一括取得、サーバー側でのメモリー検索、取得列の最小化を行う。データ件数と実測速度を見て、アーカイブやデータ分割の必要性を判断する。

## 初期化・移行方針

1. `Settings`からスキーマバージョンを読む。
2. 必須シートの有無とヘッダーを検査する。
3. 未作成シートはヘッダー付きで作成する。
4. Reservationsのv1ヘッダーであることと、追加列にデータがないことを確認し、`return_condition`だけを追加する。
5. その他の列不足・並び違い・未知列は自動修復せず、変更前に停止する。
6. バージョン別の明示的な移行処理だけを実行し、完了を記録する。
7. 初期化後にシート名・ヘッダー・バージョンを再検証する。

初期管理者の登録は公開APIにせず、認証方式が確定した後に管理者だけが実行できる手順として設計する。
