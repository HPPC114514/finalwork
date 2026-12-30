import { computed, ref, watch } from "vue";
import { data, save, now, today, validate, run } from "./store";
import {
  active,
  clash,
  course,
  uid,
  periods,
  end,
  minutes,
  days,
  type Course,
} from "../models/data";
import {
  request,
  courseBody,
  courses,
  readCourse,
  type CourseDTO,
} from "../models/api";
function monday(date: Date) {
  const d = new Date(date);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - (d.getDay() || 7) + 1);
  return d;
}
export function useSchedule() {
  const current = computed(() => data.value.week);
  const week = ref(current.value),
    day = ref(today.value),
    setting = ref(0);
  watch(current, (w) => (week.value = w));
  async function setWeek() {
    if (await save({ week: setting.value })) {
      week.value = current.value;
      setting.value = 0;
    }
  }
  const dates = computed(() =>
    days.map((_, i) => {
      const d = monday(now.value);
      d.setDate(d.getDate() + 7 * (week.value - current.value) + i);
      return d.getMonth() + 1 + "/" + d.getDate();
    }),
  );
  const rows = computed(() =>
    data.value.courses
      .filter((c) => active(c, week.value))
      .sort((a, b) => a.start - b.start),
  );
  const reminder = computed(() => {
    const t = now.value.getHours() * 60 + now.value.getMinutes();
    const list = data.value.courses
      .filter((c) => c.day === today.value && active(c, current.value))
      .sort((a, b) => a.start - b.start);
    for (const c of list) {
      const startTime = periods[c.start - 1];
      const endTime = end(c.stop);
      if (!startTime || !endTime) continue;
      const a = minutes(startTime),
        b = minutes(endTime);
      if (t < b)
        return {
          label: t < a ? "下一节课" : "正在上课",
          title: c.name,
          detail: [c.place, startTime + " – " + endTime]
            .filter(Boolean)
            .join(" · "),
          left:
            (t < a ? "距上课 " : "距下课 ") + ((t < a ? a : b) - t) + " 分钟",
        };
    }
    return {
      label: "今日课表",
      title: list.length ? "今天的课程已结束" : "今天没有课程",
      detail: "享受自由安排的时光吧",
    };
  });
  const draft = ref<Course>(),
    errors = ref<Record<string, string>>({});
  const editing = computed(() =>
    data.value.courses.some((x) => x.id === draft.value?.id),
  );
  function edit(c?: Course) {
    errors.value = {};
    draft.value = c
      ? { ...c }
      : {
          id: uid(),
          name: "",
          teacher: "",
          place: "",
          day: day.value,
          start: 1,
          stop: Math.min(2, periods.length),
          from: 1,
          to: 20,
          rule: "每周",
        };
  }
  async function submit(remove = false) {
    const result = course.safeParse(draft.value);
    errors.value = validate(result);
    if (!remove && !result.success) return;
    const id = draft.value!.id;
    const updating = editing.value;
    const list = data.value.courses.filter((x) => x.id !== id);
    let removed: Course[] = [];
    if (remove) {
      if (!confirm("确定删除这门课程？")) return;
      removed = [draft.value!];
    } else if (result.success) {
      const conflicts = list.filter((x) => clash(result.data, x));
      if (
        conflicts.length &&
        !confirm(
          "时间冲突，确定删除下列整门课程并覆盖？取消可继续调整。\n" +
            conflicts
              .map(
                (x) =>
                  x.name +
                  " " +
                  days[x.day - 1] +
                  " 第" +
                  x.start +
                  "–" +
                  x.stop +
                  "节 第" +
                  x.from +
                  "–" +
                  x.to +
                  "周 " +
                  x.rule,
              )
              .join("\n"),
        )
      )
        return;
      removed = conflicts;
    }

    if (
      await run(
        async () => {
          if (!remove && result.success) {
            const row = await request<CourseDTO>(
              updating ? "/courses/" + id : "/courses",
              updating ? "PUT" : "POST",
              courseBody(result.data),
            );
            list.push(readCourse(row));
          }
          try {
            for (const c of removed)
              await request("/courses/" + c.id, "DELETE");
            data.value.courses = list.filter((c) => !removed.includes(c));
          } catch {
            draft.value = undefined;
            data.value.courses = await courses();
            throw Error("删除未全部完成，已刷新课表，请核对冲突课程");
          }
        },
        remove ? "课程已删除" : "课程已保存",
      )
    )
      draft.value = undefined;
  }
  function color(s: string) {
    const preset = [
      "高等数学",
      "大学英语",
      "数据结构",
      "大学物理",
      "线性代数",
      "体育",
      "计算机网络",
      "思想道德与法治",
    ].indexOf(s);
    return preset >= 0
      ? preset % 7
      : [...s].reduce((a, b) => a + b.charCodeAt(0), 0) % 7;
  }
  return {
    current,
    week,
    day,
    setting,
    setWeek,
    dates,
    rows,
    reminder,
    draft,
    errors,
    editing,
    edit,
    submit,
    color,
  };
}
