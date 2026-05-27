## 1. 架构设计

```mermaid
flowchart TB
    subgraph Frontend["前端层 - 原生JS"]
        A["index.html"]
        B["app.js - 页面路由与交互"]
        C["style.css - 样式"]
    end
    subgraph Backend["后端层 - Python标准库"]
        D["server.py - HTTP服务器"]
        E["API路由处理"]
    end
    subgraph Data["数据层 - SQLite"]
        F["feedbacks表"]
        G["tags表"]
        H["feedback_tags关联表"]
    end
    A --> B
    B -->|fetch API| E
    E --> D
    D -->|SQL| F
    D -->|SQL| G
    D -->|SQL| H
```

## 2. 技术说明

- 前端：原生HTML + CSS + JavaScript，无框架依赖
- 后端：Python标准库 http.server + json + sqlite3
- 数据库：SQLite3（单文件数据库，随项目存储）
- 启动方式：`python server.py`，监听 `localhost:8080`
- 无需安装任何第三方包

## 3. 路由定义

| 路由 | 用途 |
|------|------|
| GET / | 返回 index.html 主页面 |
| GET /style.css | 返回样式文件 |
| GET /app.js | 返回前端脚本 |

## 4. API定义

### 4.1 反馈管理

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | /api/feedbacks | 获取反馈列表（支持筛选） | Query: tag, module, urgency | `{data: [Feedback]}` |
| POST | /api/feedbacks | 创建反馈 | `{customer_name, content, channel, urgency, module}` | `{data: Feedback}` |
| PUT | /api/feedbacks/:id | 更新反馈 | `{customer_name?, content?, channel?, urgency?, module?}` | `{data: Feedback}` |
| DELETE | /api/feedbacks/:id | 删除反馈 | - | `{success: true}` |

### 4.2 标签管理

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | /api/tags | 获取所有标签 | - | `{data: [Tag]}` |
| POST | /api/tags | 创建标签 | `{name}` | `{data: Tag}` |
| POST | /api/feedbacks/:id/tags | 给反馈添加标签 | `{tag_id}` | `{success: true}` |
| DELETE | /api/feedbacks/:id/tags/:tag_id | 移除反馈的标签 | - | `{success: true}` |

### 4.3 统计

| 方法 | 路径 | 说明 | 响应 |
|------|------|------|------|
| GET | /api/stats/urgency | 各紧急程度数量 | `{data: {low: n, medium: n, high: n, urgent: n}}` |
| GET | /api/stats/modules | 各模块反馈数量 | `{data: [{module: str, count: n}]}` |
| GET | /api/stats/weekly | 本周vs上周对比 | `{data: {this_week: n, last_week: n, change: n}}` |

### 4.4 数据类型

```typescript
interface Feedback {
  id: number
  customer_name: string
  content: string
  channel: "邮件" | "微信" | "电话" | "工单"
  urgency: "低" | "中" | "高" | "紧急"
  module: string
  tags: Tag[]
  created_at: string
}

interface Tag {
  id: number
  name: string
}
```

## 5. 服务器架构图

```mermaid
flowchart LR
    A["HTTP请求"] --> B["CustomRequestHandler"]
    B --> C{"路由判断"}
    C -->|静态文件| D["serve_file()"]
    C -->|/api/feedbacks| E["handle_feedbacks()"]
    C -->|/api/tags| F["handle_tags()"]
    C -->|/api/stats| G["handle_stats()"]
    E --> H["SQLite3"]
    F --> H
    G --> H
```

## 6. 数据模型

### 6.1 数据模型定义

```mermaid
erDiagram
    feedbacks {
        INTEGER id PK
        TEXT customer_name
        TEXT content
        TEXT channel
        TEXT urgency
        TEXT module
        TEXT created_at
    }
    tags {
        INTEGER id PK
        TEXT name UK
    }
    feedback_tags {
        INTEGER feedback_id FK
        INTEGER tag_id FK
    }
    feedbacks ||--o{ feedback_tags : "has"
    tags ||--o{ feedback_tags : "has"
```

### 6.2 数据定义语言

```sql
CREATE TABLE IF NOT EXISTS feedbacks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    content TEXT NOT NULL,
    channel TEXT NOT NULL CHECK(channel IN ('邮件', '微信', '电话', '工单')),
    urgency TEXT NOT NULL CHECK(urgency IN ('低', '中', '高', '紧急')),
    module TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS feedback_tags (
    feedback_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    PRIMARY KEY (feedback_id, tag_id),
    FOREIGN KEY (feedback_id) REFERENCES feedbacks(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_feedbacks_urgency ON feedbacks(urgency);
CREATE INDEX IF NOT EXISTS idx_feedbacks_module ON feedbacks(module);
CREATE INDEX IF NOT EXISTS idx_feedbacks_created_at ON feedbacks(created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_tags_feedback ON feedback_tags(feedback_id);
CREATE INDEX IF NOT EXISTS idx_feedback_tags_tag ON feedback_tags(tag_id);
```
