import { ref, type Ref } from "vue";
import {
  request,
  readBook,
  profileBody,
  type ProfileDTO,
} from "../models/api";
import { profile as profileSchema, type Book, type ProfileDraft } from "../models/data";
import { account, message, notify, run, syncData, validate } from "./store";

export const README_TEMPLATE = `# 你好，我是新同学 👋

欢迎来到我的校园生活通个人主页！

## 关于我

- 🎓 学院 / 专业：在这里填写你的信息
- 📚 常用学习地点：图书馆 / 教学楼
- 💬 联系方式：可在在售闲置中查看或发起在线私聊

## 本学期计划

- [x] 配置个人头像与显示名称
- [ ] 整理本学期闲置物品与二手教材
- [ ] 用 README.md 记录学习路线

## 推荐课程 / 书单

| 课程 | 推荐资料 | 备注 |
|---|---|---|
| 高等数学 | 同济第七版 | 适合期中期末复习 |
| 数据结构 | 严蔚敏 C 语言版 | 经典习题整理 |

> 提示：你可以在「编辑主页」中实时预览 Markdown 效果，也可以直接导入本地 \`.md\` 文件。
`;

export function useProfile(targetUsername: Ref<string | undefined>) {
  const data = ref<ProfileDTO>();
  const books = ref<Book[]>([]);
  const loading = ref(false);
  const notFound = ref(false);
  const errorMsg = ref("");

  const editing = ref(false);
  const preview = ref(false);
  const draft = ref<ProfileDraft>({
    displayName: "",
    bio: "",
    avatar: "",
    avatarKey: null,
    readmeMd: "",
  });
  const errors = ref<Record<string, string>>({});
  const uploading = ref(false);
  const saving = ref(false);

  let loadSeq = 0;

  function applyProfile(dto: ProfileDTO) {
    data.value = dto;
    const viewerName = account.value?.username ?? "";
    books.value = dto.books.map((b) => readBook(b, viewerName));
  }

  async function load() {
    const seq = ++loadSeq;
    loading.value = true;
    notFound.value = false;
    errorMsg.value = "";
    editing.value = false;
    preview.value = false;
    errors.value = {};
    try {
      const target = targetUsername.value?.trim();
      const url = target
        ? "/profiles/" + encodeURIComponent(target)
        : "/profile";
      const dto = await request<ProfileDTO>(url);
      if (seq !== loadSeq) return;
      applyProfile(dto);
    } catch (e) {
      if (seq !== loadSeq) return;
      const msg = message(e);
      if (msg.includes("不存在")) {
        notFound.value = true;
        data.value = undefined;
        books.value = [];
      } else {
        errorMsg.value = msg;
      }
    } finally {
      if (seq === loadSeq) loading.value = false;
    }
  }

  function startEdit() {
    if (!data.value?.isOwner) return;
    errors.value = {};
    preview.value = false;
    draft.value = {
      displayName: data.value.displayName ?? "",
      bio: data.value.bio ?? "",
      avatar: data.value.avatarUrl ?? "",
      avatarKey: data.value.avatarKey ?? null,
      readmeMd: data.value.readmeMd ?? "",
    };
    editing.value = true;
  }

  function cancelEdit() {
    editing.value = false;
    preview.value = false;
    errors.value = {};
  }

  async function uploadAvatar(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    uploading.value = true;
    errors.value.avatar = "";
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 5242880
      ) {
        throw Error("请选择 5 MB 以内有效的 JPG、PNG 或 WebP 图片");
      }
      const img = await createImageBitmap(file);
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      const out = Math.min(400, side);
      const canvas = document.createElement("canvas");
      canvas.width = out;
      canvas.height = out;
      canvas.getContext("2d")!.drawImage(img, sx, sy, side, side, 0, 0, out, out);
      img.close();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.85),
      );
      if (!blob || blob.size > 2097152) {
        throw Error("头像压缩失败，请换一张图片");
      }
      const form = new FormData();
      form.append("kind", "avatar");
      form.append("file", blob, "avatar.jpg");
      await run(async () => {
        const uploaded = await request<{ key: string; url: string }>(
          "/uploads",
          "POST",
          form,
        );
        draft.value.avatar = uploaded.url;
        draft.value.avatarKey = uploaded.key;
      }, "头像已上传，保存主页后生效");
    } catch (e) {
      errors.value.avatar = message(e);
    } finally {
      uploading.value = false;
    }
  }

  async function importMarkdown(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    errors.value.readmeMd = "";
    if (file.size > 51200) {
      errors.value.readmeMd = "Markdown 文件不能超过 50 KB";
      return;
    }
    try {
      const text = (await file.text()).replace(/\r\n/g, "\n");
      if (text.length > 10000) {
        errors.value.readmeMd = "README.md 内容不能超过 10000 字";
        return;
      }
      draft.value.readmeMd = text;
      preview.value = false;
      notify("已导入 " + file.name);
    } catch {
      errors.value.readmeMd = "读取 Markdown 文件失败";
    }
  }

  function applyTemplate() {
    if (
      draft.value.readmeMd.trim() &&
      !confirm("插入模板将覆盖当前编辑的 README.md 内容，确定继续？")
    ) {
      return;
    }
    draft.value.readmeMd = README_TEMPLATE;
    errors.value.readmeMd = "";
    preview.value = false;
    notify("已插入示例模板");
  }

  async function saveProfile() {
    const result = profileSchema.safeParse(draft.value);
    errors.value = validate(result);
    if (!result.success) return;

    saving.value = true;
    try {
      await run(async () => {
        const updated = await request<ProfileDTO>(
          "/profile",
          "PUT",
          profileBody(result.data),
        );
        applyProfile(updated);
        if (account.value) {
          account.value = {
            ...account.value,
            displayName: updated.displayName,
            avatarUrl: updated.avatarUrl,
          };
        }
        await syncData();
        editing.value = false;
        preview.value = false;
      }, "个人主页已保存");
    } finally {
      saving.value = false;
    }
  }

  async function shareLink() {
    if (!data.value) return;
    const url =
      location.origin + "/u/" + encodeURIComponent(data.value.username);
    try {
      await navigator.clipboard.writeText(url);
      notify("主页链接已复制");
    } catch {
      notify("复制失败，请手动复制：" + url);
    }
  }

  return {
    data,
    books,
    loading,
    notFound,
    errorMsg,
    editing,
    preview,
    draft,
    errors,
    uploading,
    saving,
    load,
    startEdit,
    cancelEdit,
    uploadAvatar,
    importMarkdown,
    applyTemplate,
    saveProfile,
    shareLink,
  };
}
