import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

function fixture(mode, data) {
  const script = fileURLToPath(new URL("./fixture.mjs", import.meta.url));
  // Run the generated Prisma client under Node's native TypeScript loader.
  const child = spawnSync(process.execPath, [script, mode], {
    input: JSON.stringify(data), encoding: "utf8", timeout: 15000,
  });
  if (child.status !== 0) throw new Error("Browser fixture failed: " + mode);
  return JSON.parse(child.stdout);
}

test("open registration, finance records, dashboard and logout", async ({ page }) => {
  const origin = new URL(process.env.TEST_APP_ORIGIN);
  const url = new URL(process.env.TEST_DATABASE_URL);
  expect(origin.hostname).toBe("127.0.0.1");
  expect(url.hostname).toBe("127.0.0.1");
  const username = "qa-" + randomUUID();
  const password = randomUUID();
  try {

    await page.goto("/");
    await page.getByRole("button", { name: "Тіркелу", exact: true }).click();
    await page.locator('input[name="username"]').fill(username);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('input[name="confirm"]').fill(password);
    const registered = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/register");
    await page.locator('button[type="submit"]').click();
    expect((await registered).status()).toBe(201);
    await expect(page.locator("nav").first()).toBeVisible();
    await page.goto("/accounts");
    await page.getByRole("button", { name: "Шот қосу", exact: true }).click();
    const account = page.getByRole("dialog");
    const closeButton=account.getByRole("button").first();
    await closeButton.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(account.locator('button[type="submit"]')).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(closeButton).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(account).toHaveCount(0);
    const addAccount=page.getByRole("button",{name:"Шот қосу",exact:true});
    await expect(addAccount).toBeFocused();
    await page.keyboard.press("Enter");
    await account.getByLabel("Шот атауы").fill("Оқу шоты");
    await account.locator('button[type="submit"]').click();
    await expect(page.getByText("Оқу шоты", { exact: true })).toBeVisible();

    await page.goto("/transactions");
    await page.getByRole("button", { name: "Транзакция қосу", exact: true }).first().click();
    const transaction = page.getByRole("dialog");
    await transaction.locator("input").first().fill("Сынақ кірісі");
    const accountPicker = transaction.getByRole("combobox", { name: "Шот", exact: true });
    await accountPicker.selectOption({ label: "Оқу шоты · KZT" });
    await transaction.getByRole("button", { name: "Кіріс", exact: true }).click();
    await transaction.locator('input[inputmode="decimal"]').fill("17500");
    await transaction.locator('button[type="submit"]').click();
    await expect(page.getByText("Сынақ кірісі", { exact: true })).toBeVisible();

    await page.goto("/dashboard");
    await expect(page.getByText("Сынақ кірісі", { exact: true })).toBeVisible();
    await page.goto("/goals");
    await page.getByRole("button", { name: "Жаңа мақсат", exact: true }).click();
    const goal = page.getByRole("dialog");
    await goal.locator("input").nth(0).fill("Кітап қоры");
    await goal.locator("input").nth(1).fill("12500");
    await goal.locator('button[type="submit"]').click();
    await expect(page.getByRole("heading", { name: "Кітап қоры" })).toBeVisible();
    await page.getByRole("button", { name: "Шығу", exact: true }).first().click();
    await expect(page.locator('input[name="username"]')).toBeVisible();
    const after = await page.request.get("/api/finance");
    expect(after.status()).toBe(401);
    await page.locator('input[name="username"]').fill(username);
    await page.locator('input[name="password"]').fill(password);
    const login=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/auth/login");
    await page.locator('button[type="submit"]').click();
    expect((await login).status()).toBe(200);
    await page.goto("/simulations");
    await page.getByLabel("Бастапқы сома (₸)").first().fill("100");
    await page.getByLabel("Ай сайынғы жарна (₸)").first().fill("0");
    await page.getByLabel("Болжамды жылдық мөлшерлеме (%)").fill("12");
    await page.getByLabel("Болжамды жылдық инфляция (%)").fill("0");
    await page.getByLabel("Мерзім (ай)").first().fill("2");
    await expect(page.getByText("102,01 ₸", { exact: true }).first()).toBeVisible();
    await page.locator(".language-select").first().selectOption("ru");
    await expect(page.getByLabel("Начальная сумма (₸)").first()).toBeVisible();
    await page.locator(".language-select").first().selectOption("en");
    await expect(page.getByLabel("Initial amount (₸)").first()).toBeVisible();
    await expect(page.getByText("102.01 ₸", { exact: true }).first()).toBeVisible();
    await page.locator(".language-select").first().selectOption("kk");
    await page.goto("/profile");
    const download=page.waitForEvent("download");
    await page.getByRole("link",{name:/JSON/}).click();
    expect((await download).suggestedFilename()).toBe("qarjy-export.json");
    await page.getByRole("button", { name: "Аккаунтты мұрағаттау", exact: true }).click();
    const archive = page.getByRole("dialog");
    await expect(archive.getByText(/Қаржылық жазбалар сақталады/)).toBeVisible();
    await archive.getByLabel("Қазіргі құпиясөз").fill(password);
    const archived = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/profile/archive");
    await archive.getByRole("button", { name: "Аккаунтты мұрағаттау", exact: true }).click();
    expect((await archived).status()).toBe(200);
    await expect(page.locator('input[name="username"]')).toBeVisible();
    expect((await page.request.get("/api/finance")).status()).toBe(401);
  } finally {
    fixture("cleanup", { username });
  }
});

test("mobile administrator edits a multilingual quiz using the keyboard", async ({page})=>{
  const origin=process.env.TEST_APP_ORIGIN;
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  const username="qa-"+randomUUID(), password=randomUUID();
  const headers={origin};
  const slug="qa-"+randomUUID();
  const title={kk:"QA сабақ",ru:"QA урок",en:"QA lesson"};
  const remove=[];
  try{
    const registered=await page.request.post("/api/auth/register",{headers,data:{username,password}});
    expect(registered.status()).toBe(201);
    fixture("admin",{username});
    expect((await page.request.post("/api/auth/logout",{headers})).ok()).toBeTruthy();
    expect((await page.request.post("/api/auth/login",{headers,data:{username,password}})).status()).toBe(200);
    const resource=async data=>{
      const response=await page.request.post("/api/admin/academy",{headers,data});
      expect(response.status()).toBe(201); const {id}=await response.json();
      remove.unshift({kind:data.kind,id}); return id;
    };
    const trackId=await resource({kind:"track",title,position:0,slug,isBonus:false,published:false});
    const moduleId=await resource({kind:"module",title,position:0,trackId});
    const lessonId=await resource({kind:"lesson",title,position:0,slug,moduleId,published:false,content:title,sourceUrl:"",lastReviewed:""});
    await page.goto("/admin/accounts");
    await page.locator(".language-select").first().selectOption("ru");
    await expect(page.getByRole("heading", { name: "Панель администратора" })).toBeVisible();
    await page.getByRole("button", { name: "Пользователи", exact: true }).click();
    await expect(page.getByLabel("Имя или email")).toBeVisible();
    await page.locator(".language-select").first().selectOption("en");
    await expect(page.getByRole("heading", { name: "Admin panel" })).toBeVisible();
    await expect(page.getByLabel("Name or email")).toBeVisible();
    await page.locator(".language-select").first().selectOption("kk");
    await page.setViewportSize({width:390,height:844});
    await page.goto("/admin/academy");
    const row=page.locator("li").filter({has:page.getByRole("button",{name:title.kk,exact:true})});
    const add=row.getByRole("button",{name:"Тест сұрағын қосу"});
    await add.focus(); await page.keyboard.press("Enter");
    const dialog=page.getByRole("dialog");
    for(const [lang,locale] of [["Қазақша","kk"],["Русский","ru"],["English","en"]]){
      await dialog.getByRole("button",{name:lang,exact:true}).click();
      await dialog.locator("textarea").nth(0).fill(title[locale]);
      await dialog.locator("textarea").nth(1).fill(title[locale]);
      await dialog.getByLabel("Жауап нұсқасы 1",{exact:true}).fill("A "+locale);
      await dialog.getByLabel("Жауап нұсқасы 2",{exact:true}).fill("B "+locale);
    }
    const saved=page.waitForResponse(r=>r.request().method()==="PUT" && new URL(r.url()).pathname==="/api/admin/academy");
    await dialog.getByRole("button",{name:"Сақтау",exact:true}).click();
    expect((await saved).status()).toBe(201);
    const response=await page.request.get("/api/admin/academy",{headers});
    const lesson=(await response.json()).tracks.flatMap(t=>t.modules).flatMap(m=>m.lessons).find(l=>l.id===lessonId);
    expect(lesson.quiz.questions[0].prompt).toEqual(title);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect((await page.request.post("/api/auth/logout",{headers})).ok()).toBeTruthy();
    expect((await page.request.get("/api/admin/academy")).status()).toBe(401);
  }finally{
    if(remove.length){await page.request.post("/api/auth/login",{headers,data:{username,password}});
      for(const data of remove)await page.request.delete("/api/admin/academy",{headers,data});
    }
    fixture("cleanup",{username});
  }
});

test("base colors and keyboard focus are visible in light and dark themes", async ({ page }) => {
  await page.goto("/");
  const input = page.locator('input[name="username"]');
  await input.focus();
  for (const theme of ["light", "dark"]) {
    const result = await page.evaluate((selectedTheme) => {
      document.documentElement.dataset.theme = selectedTheme;
      const root = getComputedStyle(document.documentElement);
      const luminance = (token) => {
        const value = root.getPropertyValue(token).trim().slice(1);
        const hex = value.length === 3 ? [...value].map((digit) => digit + digit).join("") : value;
        const rgb = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
          .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
        return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
      };
      const ratio = (first, second) => {
        const a = luminance(first), b = luminance(second);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const ratios = ["--background", "--surface", "--surface-soft"].flatMap((background) =>
        ["--foreground", "--muted", "--faint", "--green"].map((foreground) => ratio(background, foreground)));
      const focus = getComputedStyle(document.activeElement);
      return { minimum: Math.min(...ratios), outline: focus.outlineStyle, width: parseFloat(focus.outlineWidth) };
    }, theme);
    expect(result.minimum).toBeGreaterThanOrEqual(4.5);
    expect(result.outline).not.toBe("none");
    expect(result.width).toBeGreaterThanOrEqual(2);
  }
});
