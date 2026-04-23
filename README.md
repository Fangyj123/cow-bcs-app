# 奶牛人工体况评分系统（跨平台移动端 + 管理后台 + Supabase）

这是一套完整的单仓库模板，包含：

- `apps/expert-mobile`：专家手机端评分 App（React Native + Expo + Expo Router）
- `apps/admin-web`：管理员电脑端后台（Next.js App Router）
- `supabase/schema.sql`：数据库表、RLS 权限策略、RPC 函数、Storage 策略

## 一、快速开始（运行项目）

### 方式一：直接使用已安装的依赖（推荐）

如果项目中已包含 `node_modules` 文件夹，可以直接运行：

```bash
# 启动管理后台（浏览器访问 http://localhost:3000）
npm run dev:web

# 启动专家移动端（使用 Expo Go App 扫描二维码）
cd apps/expert-mobile
npx expo start --clear --port 8083
```

### 方式二：重新安装依赖

如果 `node_modules` 文件夹不存在或运行出错，请执行：

```bash
# 1. 安装根目录依赖
npm install

# 2. 进入专家移动端目录安装依赖
cd apps/expert-mobile
npm install --legacy-peer-deps

# 3. 进入管理后台目录安装依赖
cd ../admin-web
npm install

# 4. 启动项目
# 启动管理后台（在根目录执行）
npm run dev:web

# 启动专家移动端（在 expert-mobile 目录执行）
cd apps/expert-mobile
npx expo start --clear --port 8083
```

### 环境要求

- **Node.js**: 18.x 或更高版本
- **npm**: 9.x 或更高版本
- **Expo Go App**: 手机安装 Expo Go（支持 SDK 51）

### 环境变量配置

首次运行前，需要配置 Supabase 连接信息：

1. 复制 `.env.example` 到两个应用目录：
   ```bash
   cp .env.example apps/admin-web/.env.local
   cp .env.example apps/expert-mobile/.env
   ```

2. 编辑两个文件，填入您的 Supabase 项目信息：
   ```
   NEXT_PUBLIC_SUPABASE_URL=您的Supabase项目URL
   NEXT_PUBLIC_SUPABASE_ANON_KEY=您的Supabase匿名密钥
   ```

### 数据库初始化

在 Supabase 控制台执行 `supabase/schema.sql` 中的所有 SQL 语句，完成数据库表创建。

---

## 二、推荐技术栈

- **移动端**：Expo / React Native / TypeScript / Expo Router
- **手势缩放与图片交互**：React Native Gesture Handler + Reanimated
- **管理后台**：Next.js App Router + TypeScript
- **后端 / 数据库 / 存储 / 登录鉴权**：Supabase Auth + Postgres + Storage + RLS

Expo 支持一套 JavaScript/TypeScript 代码构建 Android、iOS 和 Web 应用；Expo Router 提供文件式路由。([Expo 文档](https://docs.expo.dev/router/introduction/))  
Next.js 官方文档把 App Router 作为当前主要路由体系。([Next.js 文档](https://nextjs.org/docs/app))  
Supabase 提供 Postgres、Auth、Storage，并且 Auth 与数据库 RLS 能直接配合做授权。([Supabase Auth 文档](https://supabase.com/docs/guides/auth))  
图片放大缩小可以通过 Gesture Handler 的 pinch gesture 实现，并与 Reanimated 配合获得流畅交互。([Gesture Handler 文档](https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pinch-gesture/))

## 三、完整项目目录结构

```text
cow-bcs-app/
├─ .env.example
├─ package.json
├─ README.md
├─ supabase/
│  └─ schema.sql
└─ apps/
   ├─ admin-web/
   │  ├─ app/
   │  │  ├─ globals.css
   │  │  ├─ layout.tsx
   │  │  ├─ page.tsx
   │  │  ├─ login/
   │  │  │  └─ page.tsx
   │  │  └─ dashboard/
   │  │     ├─ layout.tsx
   │  │     ├─ page.tsx
   │  │     ├─ cows/
   │  │     │  └─ new/
   │  │     │     └─ page.tsx
   │  │     └─ scores/
   │  │        └─ page.tsx
   │  ├─ components/
   │  │  ├─ AdminShell.tsx
   │  │  ├─ CowUploadForm.tsx
   │  │  └─ DashboardCards.tsx
   │  ├─ lib/
   │  │  ├─ supabase-browser.ts
   │  │  └─ types.ts
   │  ├─ next-env.d.ts
   │  ├─ next.config.mjs
   │  ├─ package.json
   │  └─ tsconfig.json
   └─ expert-mobile/
      ├─ app/
      │  ├─ _layout.tsx
      │  ├─ index.tsx
      │  ├─ login.tsx
      │  └─ (tabs)/
      │     ├─ _layout.tsx
      │     ├─ index.tsx
      │     └─ history.tsx
      ├─ components/
      │  ├─ ScoreButtons.tsx
      │  └─ ZoomableCowViewer.tsx
      ├─ lib/
      │  ├─ auth-store.ts
      │  ├─ constants.ts
      │  └─ supabase.ts
      ├─ types/
      │  └─ domain.ts
      ├─ app.json
      ├─ babel.config.js
      ├─ package.json
      └─ tsconfig.json
```

## 四、数据库表设计

### 1. `profiles`
存储账号资料与角色信息。

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | 对应 `auth.users.id` |
| email | text | 邮箱 |
| full_name | text | 姓名 |
| role | user_role | `admin` 或 `expert` |
| created_at | timestamptz | 创建时间 |

### 2. `cows`
奶牛基础信息。

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | 主键 |
| ear_tag | text | 耳标号，唯一 |
| display_name | text | 展示名，可空 |
| breed | text | 品种，可空 |
| is_active | boolean | 是否启用 |
| created_by | uuid | 创建管理员 |
| created_at | timestamptz | 创建时间 |

### 3. `cow_images`
奶牛四视角图片。

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | 主键 |
| cow_id | uuid | 对应奶牛 |
| view_type | image_view_type | `left/right/top/rear_top` |
| storage_path | text | Storage 文件路径 |
| uploaded_by | uuid | 上传管理员 |
| created_at | timestamptz | 创建时间 |

### 4. `scores`
专家打分记录。

| 字段 | 类型 | 说明 |
|---|---|---|
| id | uuid | 主键 |
| cow_id | uuid | 奶牛 ID |
| expert_id | uuid | 专家 ID |
| score | numeric(3,2) | 体况评分，要求 0.25 步长 |
| notes | text | 备注 |
| created_at | timestamptz | 创建时间 |

### 5. 关键约束
- `ear_tag` 唯一
- 每头奶牛每个视角最多一张图：`unique(cow_id, view_type)`
- 每位专家对每头奶牛只允许提交一次评分：`unique(cow_id, expert_id)`
- 评分步长限制为 0.25

## 五、页面流程图

### 1. 管理端流程

```mermaid
flowchart TD
  A[管理员登录] --> B[后台首页]
  B --> C[新增奶牛]
  C --> D[输入耳标号与基础信息]
  D --> E[上传四视角图片]
  E --> F[写入 cows 与 cow_images]
  B --> G[查看评分记录]
  G --> H[按耳标号/专家/时间筛选]
```

### 2. 专家端流程

```mermaid
flowchart TD
  A[专家登录] --> B[进入待评分页]
  B --> C[系统拉取下一头未评分奶牛]
  C --> D[自动轮播四视角图片]
  D --> E[手势放大缩小查看细节]
  E --> F[点击体况分数]
  F --> G[写入 scores]
  G --> H[自动切换到下一头奶牛]
  H --> C
```

## 六、核心功能说明

### 管理端
- 管理员邮箱密码登录
- 新建奶牛
- 上传左方、右方、正上方、后上方四张图片
- 图片存入 `cow-images` bucket
- 保存图片路径到 `cow_images`
- 查看评分记录

### 专家端
- 专家邮箱密码登录
- 自动读取"当前专家尚未评分"的下一头奶牛
- 自动轮播 4 个视角
- 支持图片手势缩放
- 提交评分后自动进入下一头
- 历史记录页查看自己已提交评分

## 七、初始化账号方式

### 方案 A：在 Supabase 后台手工创建用户
1. 在 Authentication > Users 中创建一个管理员账号和一个专家账号
2. 这些账号首次登录后，会自动触发 `profiles` 插入触发器
3. 然后手工执行 SQL 调整角色：

```sql
update public.profiles
set role = 'admin'
where email = 'admin@example.com';

update public.profiles
set role = 'expert'
where email = 'expert@example.com';
```

## 八、常见问题

### Q: 其他人拿到项目后可以直接运行吗？
**A:** 如果包含 `node_modules` 文件夹，且对方的 Node.js 版本兼容（18.x+），可以直接运行。否则需要重新安装依赖。

### Q: 移动端在手机上无法连接？
**A:** 确保手机和电脑在同一局域网，或者使用 Expo 的隧道模式：`npx expo start --tunnel`

### Q: 出现 "Invalid hook call" 错误？
**A:** 这是因为 React 版本冲突。请删除所有 `node_modules` 文件夹并重新安装依赖。

## 九、说明

这套代码是完整的可落地基础版，已经覆盖：
- 单仓库目录
- 数据库与权限
- 移动端登录/评分/自动下一头
- 图片自动切换 + 手势缩放
- 管理端上传与评分记录查看

后续你还可以继续扩展：
- 专家多轮复评分
- 导出 Excel
- 管理端图片预览与重传
- 评分统计图表
- 耳标号搜索与批量导入
- 管理端审核流程

## 十、参考文档
Expo 适合构建跨平台原生应用，Expo CLI 与 create-expo-app 仍是官方推荐入口。  
Expo SecureStore 可用于在设备端加密保存登录态。  
Supabase Auth 与 Postgres/RLS 原生协同，Storage 也支持基于策略控制文件访问。  
Next.js 官方文档当前以 App Router 为主要路由体系之一。
