// 供本地预览、静态导出和公开仓库的定时任务共用。只依赖 Node 内置的 fetch。
const URL = "https://www.7timer.info/bin/api.pl?lon=113.88&lat=22.55&product=civil&output=json";
const HOUR = 3600_000;
const TYPES = /^(clear|pcloudy|mcloudy|cloudy|humid|lightrain|oshower|ishower|lightsnow|rain|snow|rainsnow|ts|tsrain)(?:day|night)$/;

/** 从 UTC 起报时刻算出各预报时刻。保留温度、云量和天气，去掉风力等无关字段。 */
export function compactForecast(data, now = Date.now()) {
  const init = data?.init;
  if (data?.product !== "civil" || typeof init !== "string" || !/^\d{10}$/.test(init) ||
      !Array.isArray(data.dataseries)) throw new Error("晴天钟数据格式异常");
  const time = Date.parse(`${init.slice(0, 4)}-${init.slice(4, 6)}-${init.slice(6, 8)}T${init.slice(8)}:00:00Z`);
  if (!Number.isFinite(time) || time > now || now - time > 48 * HOUR ||
      new Date(time).toISOString().replace(/\D/g, "").slice(0, 10) !== init) {
    throw new Error("预报起始时间异常或过旧");
  }

  const slots = [];
  for (const row of data.dataseries) {
    const { timepoint, temp2m, cloudcover, weather } = row ?? {};
    const type = typeof weather === "string" && TYPES.exec(weather)?.[1];
    if (!type || !Number.isInteger(timepoint) || timepoint < 3 || timepoint > 192 || timepoint % 3 ||
        !Number.isFinite(temp2m) || temp2m < -76 || temp2m > 60 ||
        !Number.isInteger(cloudcover) || cloudcover < 1 || cloudcover > 9) continue;
    slots.push([timepoint, Math.round(temp2m), cloudcover, type]);
  }
  // 上游有时返回不完整的文件或 -9999。不能用残缺的预报覆盖仍可用的整份缓存。
  if (slots.length !== 64 || slots.some(([offset], i) => offset !== 3 * (i + 1))) {
    throw new Error("晴天钟预报时段不完整");
  }
  return { time, slots };
}

export async function fetchForecast() {
  const response = await fetch(URL, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`晴天钟请求失败 (${response.status})`);
  return compactForecast(await response.json());
}
