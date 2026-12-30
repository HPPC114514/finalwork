interface Envelope<T> {
  data: T;
  error: null | {
    code: string;
    message: string;
    details?: { message: string }[];
  };
}

export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch("/api" + path, {
    method,
    credentials: "include",
    headers:
      body !== undefined && !form ? { "Content-Type": "application/json" } : {},
    body: form ? body : JSON.stringify(body),
  });
  const { data, error }: Envelope<T> = await response.json().catch(() => {
    throw Error("服务响应异常，请检查 Worker 是否启动");
  });
  if (error || !response.ok)
    throw Error(
      error?.details?.[0]?.message ||
        error?.message ||
        "请求失败 " + response.status,
    );
  return data;
}

export async function pages<T>(path: string) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const { items, total } = await request<{ items: T[]; total: number }>(
      path + (path.includes("?") ? "&" : "?") + "pageSize=100&page=" + page,
    );
    rows.push(...items);
    if (rows.length >= total || !items.length) return rows;
  }
}
