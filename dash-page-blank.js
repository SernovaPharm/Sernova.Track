// ===== شاشة فاضية عن قصد: إطار التطبيق بس، من غير عنوان داخلي ولا نص ولا بيانات ولا وظائف =====
export const blankPage = () => ({ title: "", blank: true, render(host) { host.innerHTML = ""; } });
