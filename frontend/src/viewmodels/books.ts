import { ref, computed } from "vue";
import { book, uid, type Book, type MarketCategory } from "../models/data";
import {
  request,
  readBook,
  bookBody,
  favorite,
  type BookDTO,
} from "../models/api";
import { data, account, run, message, save, validate, notify } from "./store";
export function useBooks() {
  const defaults = (category: "" | MarketCategory = "") => ({
    category,
    q: "",
    low: "" as number | "",
    high: "" as number | "",
    grade: "",
    sold: "",
    fav: false,
  });
  const f = ref(defaults()),
    grid = computed({
      get: () => data.value.grid,
      set: (grid: boolean) => {
        void save({ grid });
      },
    }),
    detail = ref<Book>(),
    draft = ref<Book>(),
    errors = ref<Record<string, string>>({}),
    loading = ref(false);
  const invalid = computed(
    () =>
      +f.value.low < 0 ||
      +f.value.high < 0 ||
      (f.value.low !== "" && f.value.high !== "" && f.value.low > f.value.high),
  );
  const list = computed(() => {
    const v = f.value;
    const kw = v.q.trim().toLowerCase();
    return data.value.books.filter(
      (b) =>
        (!v.category || b.category === v.category) &&
        (!kw ||
          [b.name, b.author, b.subject, b.description].some((x) =>
            x.toLowerCase().includes(kw),
          )) &&
        (!v.grade || v.grade === b.grade) &&
        (!v.sold ||
          v.sold === (b.hidden ? "已下架" : b.sold ? "已售" : "在售")) &&
        (!v.fav || b.favorite) &&
        (v.low === "" || v.low <= b.price) &&
        (v.high === "" || v.high >= b.price),
    );
  });
  function show(b: Book) {
    return run(async () => {
      const row = await request<BookDTO>("/books/" + encodeURIComponent(b.id));
      detail.value = readBook(row, account.value!.username);
    });
  }
  function edit(b?: Book) {
    errors.value = {};
    draft.value = b
      ? { ...b }
      : {
          id: uid(),
          category: f.value.category || "book",
          name: "",
          author: "",
          price: 0,
          subject: "",
          grade: "九成新",
          description: "",
          cover: "",
          coverKey: null,
          mine: true,
          hidden: false,
          contact: "",
          favorite: false,
          sold: false,
        };
    detail.value = undefined;
  }
  const editing = computed(() =>
    data.value.books.some((x) => x.id === draft.value?.id),
  );
  async function update(
    b: Book,
    action: "save" | "fav" | "sold" | "hide" | "remove",
  ) {
    if (action === "remove" && !confirm("确定删除这条闲置物品？")) return;
    const path = "/books/" + b.id;
    const editingExisting = editing.value;
    await run(
      async () => {
        let next: Book | undefined;
        if (action === "fav") {
          await favorite("book", b.id, b.favorite);
          next = { ...b, favorite: !b.favorite };
        } else if (action === "remove") {
          await request(path, "DELETE");
        } else {
          const row =
            action === "save"
              ? await request<BookDTO>(
                  editingExisting ? path : "/books",
                  editingExisting ? "PUT" : "POST",
                  bookBody(b),
                )
              : await request<BookDTO>(path + "/status", "PATCH", {
                  status:
                    action === "hide"
                      ? "off_shelf"
                      : b.sold || b.hidden
                        ? "on_sale"
                        : "sold",
                });
          next = readBook(row, account.value!.username);
        }
        const index = data.value.books.findIndex((x) => x.id === b.id);
        if (index < 0 && next) data.value.books.unshift(next);
        else if (index >= 0)
          data.value.books.splice(index, 1, ...(next ? [next] : []));
        if (detail.value?.id === b.id) detail.value = next;
        if (draft.value?.id === b.id) draft.value = undefined;
      },
      action === "fav"
        ? b.favorite
          ? "已取消收藏"
          : "已收藏"
        : action === "remove"
          ? "已删除"
          : "已保存",
    );
  }
  function submit() {
    if (draft.value && draft.value.category !== "book") {
      draft.value.author = "";
      draft.value.subject = "";
    }
    const result = book.safeParse(draft.value);
    errors.value = validate(result);
    if (result.success) update(result.data, "save");
  }
  async function upload(input: HTMLInputElement) {
    const file = input.files?.[0],
      target = draft.value;
    if (!file || !target) return;
    input.value = "";
    loading.value = true;
    errors.value.cover = "";
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 5242880
      )
        throw Error("请选择 5 MB 以内有效的 JPG、PNG 或 WebP 图片");
      const img = await createImageBitmap(file),
        canvas = document.createElement("canvas"),
        scale = Math.min(1, 800 / Math.max(img.width, img.height));
      canvas.width = Math.max(1, img.width * scale);
      canvas.height = Math.max(1, img.height * scale);
      canvas
        .getContext("2d")!
        .drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.8),
      );
      if (!blob || blob.size > 2097152)
        throw Error("图片压缩失败，请换一张图片");
      const form = new FormData();
      form.append("file", blob, "cover.jpg");
      await run(async () => {
        const uploaded = await request<{ key: string; url: string }>(
          "/uploads",
          "POST",
          form,
        );
        target.cover = uploaded.url;
        target.coverKey = uploaded.key;
      });
    } catch (e) {
      errors.value.cover = message(e);
    } finally {
      loading.value = false;
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify("联系方式已复制");
    } catch {
      notify("复制失败，请手动复制");
    }
  }
  return {
    f,
    defaults,
    grid,
    detail,
    draft,
    errors,
    list,
    edit,
    show,
    editing,
    update,
    submit,
    upload,
    copy,
    loading,
    invalid,
  };
}
