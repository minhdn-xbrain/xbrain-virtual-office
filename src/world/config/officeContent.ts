import { BRAND } from '../../kernel/config/brand';
import type { WorkingStatus, WorkingStatusDefinition } from '../../kernel/types/identity';
import type { ZoneId } from '../../kernel/types/zone';

export const WORKING_STATUSES: readonly WorkingStatusDefinition[] = [
  {
    id: 'available',
    labelVi: 'Đang rảnh',
    color: '#16a34a',
    bgTint: '#dcfce7',
  },
  {
    id: 'focus',
    labelVi: 'Tập trung',
    color: '#2563eb',
    bgTint: '#dbeafe',
  },
  {
    id: 'meeting',
    labelVi: 'Đang họp',
    color: '#ea580c',
    bgTint: '#ffedd5',
  },
  {
    id: 'coffee',
    labelVi: 'Đi cà phê',
    color: '#d97706',
    bgTint: '#fef3c7',
  },
] as const;

export function getWorkingStatusDefinition(status: WorkingStatus): WorkingStatusDefinition {
  return WORKING_STATUSES.find((s) => s.id === status) ?? WORKING_STATUSES[0];
}

export const ZONE_SHORT_LABELS_VI: Record<ZoneId, string> = {
  A01: 'A01 – Lễ tân',
  A02: 'A02 – Khu làm việc',
  A03: 'A03 – Phòng họp',
  A04: 'A04 – Góc cà phê',
  A05: 'A05 – Phòng quản lý',
  A06: 'A06 – Khu giao lưu',
};

export interface AnnouncementItem {
  id: string;
  category: 'announcement' | 'event' | 'reminder' | 'note';
  categoryLabelVi: string;
  titleVi: string;
  dateVi: string;
  summaryVi: string;
}

/**
 * Structured Firestore-ready company announcement feed for A01 Announcement Board.
 */
export const COMPANY_ANNOUNCEMENTS: readonly AnnouncementItem[] = [
  {
    id: 'ann-01',
    category: 'announcement',
    categoryLabelVi: 'Thông báo công ty',
    titleVi: 'Triển khai không gian làm việc số Quý IV',
    dateVi: 'Hôm nay · 08:30',
    summaryVi:
      'Toàn bộ nhóm sản phẩm và kỹ thuật cập nhật tiến độ Sprint trên bảng Kanban khu A02 trước 16:00 thứ Sáu.',
  },
  {
    id: 'ann-02',
    category: 'event',
    categoryLabelVi: 'Sự kiện sắp tới',
    titleVi: 'Teabreak & giao lưu Cờ Caro chiều thứ Sáu',
    dateVi: 'Thứ Sáu · 15:30',
    summaryVi:
      'Mời mọi người ghé góc cà phê A04 và bàn Cờ Caro tại khu giao lưu A06 để thư giãn cuối tuần.',
  },
  {
    id: 'ann-03',
    category: 'reminder',
    categoryLabelVi: 'Nhắc nhở quan trọng',
    titleVi: 'Giữ gìn không gian phòng họp A03',
    dateVi: 'Định kỳ',
    summaryVi:
      'Vui lòng tắt máy chiếu, thu gọn laptop và ly cà phê sau khi kết thúc buổi họp.',
  },
  {
    id: 'ann-04',
    category: 'note',
    categoryLabelVi: 'Ghi chú nội bộ',
    titleVi: 'Cập nhật trạng thái làm việc trên hồ sơ',
    dateVi: 'Gợi ý sử dụng',
    summaryVi:
      'Chọn trạng thái "Tập trung" hoặc "Đang họp" ở góc phải màn hình để đồng nghiệp dễ dàng phối hợp.',
  },
];

export interface MeetingActionItem {
  id: string;
  ownerVi: string;
  taskVi: string;
  dueVi: string;
  done: boolean;
}

export interface MeetingNotesDocument {
  id: string;
  roomCode: ZoneId;
  titleVi: string;
  scheduleVi: string;
  hostVi: string;
  agendaVi: readonly string[];
  discussionPointsVi: readonly string[];
  actionItems: readonly MeetingActionItem[];
}

/**
 * Structured Firestore-ready meeting notes document for A03 Meeting Projector.
 */
export const MEETING_NOTES_A03: MeetingNotesDocument = {
  id: 'meeting-a03-sprint-14',
  roomCode: 'A03',
  titleVi: `Họp đồng bộ Sprint 14 — Trải nghiệm ${BRAND.name}`,
  scheduleVi: '10:00 – 10:45 · Phòng họp A03',
  hostVi: 'Huy (Quản lý dự án)',
  agendaVi: [
    'Rà soát trải nghiệm di chuyển và góc nhìn trong không gian 3D.',
    'Thống nhất quy trình phối hợp nhóm qua kênh riêng phòng họp A03.',
    'Lập kế hoạch nâng cấp tương tác vật phẩm và khu giao lưu A06.',
  ],
  discussionPointsVi: [
    'Chế độ ánh sáng Tăng ca tối giúp dễ quan sát khu làm việc buổi chiều muộn.',
    'Tin nhắn tại khu vực mở chỉ hiển thị trong phạm vi gần (~7m) để giảm nhiễu thông tin.',
    'Các khu vực làm việc cần lối đi thông thoáng, không che khuất tầm nhìn bàn lễ tân.',
  ],
  actionItems: [
    {
      id: 'act-1',
      ownerVi: 'Minh',
      taskVi: 'Hoàn thiện đồng bộ trạng thái vật phẩm cầm tay và ghế ngồi.',
      dueVi: 'Thứ Năm',
      done: true,
    },
    {
      id: 'act-2',
      ownerVi: 'Linh',
      taskVi: 'Kiểm tra bảng màu ánh sáng Ban ngày / Hoàng hôn / Tăng ca tối.',
      dueVi: 'Thứ Sáu',
      done: false,
    },
    {
      id: 'act-3',
      ownerVi: 'An',
      taskVi: 'Chuẩn bị nội dung bảng thông báo A01 và lịch Teabreak tuần mới.',
      dueVi: 'Thứ Sáu',
      done: false,
    },
  ],
};
