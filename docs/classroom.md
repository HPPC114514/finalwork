# 自习室查询模块

本模块用于按时段查找可用空教室，直观查看整层楼的空闲分布，并快速访问常用教室。

## 必做功能

### 教室信息展示

每间教室展示以下信息：

- 所属教学楼、楼层和教室号
- 座位数（容量）
- 开放时间
- 是否有电源插座
- 距宿舍距离和距图书馆距离
- 所选时段的空闲状态

### 多条件筛选

- 核心筛选：按“星期 + 节次或时段”筛选该时段完全空闲的教室。
- 组合筛选：支持叠加教学楼筛选、勾选“仅看有插座”以及按教室号搜索。

### 多维度排序与收藏置顶

- 支持按座位数、距宿舍距离和距图书馆距离排序。
- 支持一键收藏常用教室。**已收藏的教室在查询结果中始终置顶显示。**

### 空闲状态可视化

- 双视图切换：支持在“列表视图”和“整层楼色块矩阵视图”之间切换。
- 整层楼色块视图：按教学楼与楼层分组，一屏呈现整层教室的空闲、占用和未开放状态，并标注插座与收藏状态。
- 全天占用分布：点击任意教室，查看该教室当天全天各节次的占用时间分布，便于判断是否适合连续自习。

## 加分功能

- “此刻空闲”一键筛选：自动按当前星期与当前时间所处节次，筛选立即可用的空教室。
- 楼层平面示意图：以简化平面布局展示教室的相对位置。

## Worker 教室查询

[教室接口](../worker/src/handlers/classrooms.ts) 以节次为单位。weekday（1～7）、startSection 和 endSection 必须同时提供或全部省略。省略时 status 为 null。接口没有直接接收起止钟点的参数。

- 指定时段后，超出开放时间为 closed，开放但有任一节占用为 occupied，其余为 free。onlyFree 默认 true，楼层矩阵应传 false 并读取后续分页。
- 可叠加 buildingId、hasSocket 和 q。收藏优先，其后按 sort 排序。默认 capacity 降序，distanceDorm 和 distanceLibrary 均为升序。
- 全天分布使用教室 ID 查询，可单独指定 weekday。返回 classroom、weekday 和逐节的 sections。占用表按星期和节次查询，不区分教学周。

## 前端交互

按时间查询时，前端将时段转换为重叠的节次范围，并核对教室开放时间。没有重叠节次时仅判断开放时间。列表默认只看全程空闲的教室，楼层矩阵同时显示三种状态，收藏在各组内优先显示。点击教室后读取当天逐节占用情况，并同步加载选定时段的座位网格。

## 座位预约（具体座号 + 签到与超时释放）

- **选座粒度**：按教室容量 `1..capacity` 动态生成座位网格（无需预建静态座位表），支持在列表/矩阵查看 `余座 / 总座位`。
- **预约时间范围**：统一按东八区（UTC+8）计算，支持预约**今天起 7 天内**（`0..6` 天偏移）、尚未结束、在教室开放时间内且无排课占用的节次。
- **防超卖与防一人多占**：后端通过 Cloudflare D1 单事务 `DB.batch()` + `seat_reservation_slots` 两条复合 `UNIQUE` 约束保障一致性：
  - `UNIQUE(classroom_id, reserve_date, section, seat_no)`：同一教室同日同节同一座位仅可被预约一次，并发抢座后者返回 `409 SEAT_TAKEN`。
  - `UNIQUE(user_id, reserve_date, section)`：同一账号同日同节仅可占用一个座位，重复占座返回 `409 RESERVATION_USER_CONFLICT`。
- **账号权限**：内置演示账号 `demo` 仅可浏览教室、余座与座位图，**不可预约、签到或取消**（写接口返回 `401 AUTH_REQUIRED`，`GET /api/reservations` 返回 `{ authenticated: false, items: [] }`）。
- **签到窗口与超时自动释放**：
  - 提前预约（创建早于节次开始）：开放签到为开始前 15 分钟，截止为开始后 15 分钟（且不超过节次结束）。
  - 临场预约（节次已开始但未结束）：创建即可签到，截止为创建后 15 分钟（且不超过节次结束）。
  - 超过签到截止时间未签到，或已签到预约到达节次结束时间时，系统在相关读写请求前通过 `releaseExpiredReservations()` 按需原子释放 `seat_reservation_slots` 并将超时 `pending` 预约置为 `expired`。
- **接口清单**（见 [reservations.ts](../worker/src/handlers/reservations.ts)）：
  - `GET /api/classrooms/:id/seats?date=YYYY-MM-DD&startSection=&endSection=`
  - `GET /api/reservations`
  - `POST /api/reservations`
  - `POST /api/reservations/:id/checkin`
  - `DELETE /api/reservations/:id`
- `GET /api/classrooms` 支持可选参数 `date`，传入且同时指定节次范围时返回 `reservedSeats` 与 `availableSeats`。
- 个人数据重置会释放当前账号的有效占槽并取消未结束预约，不影响公共教学楼与教室数据；备份导出/导入不包含实时共享的座位预约。
