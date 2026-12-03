# HLD Mastery Trainer

HLD Mastery Trainer is a browser-based learning app for **High-Level System Design interview preparation**.

It follows a simple learning flow:

```text
Learn → Guided → Practice
```

-   **Learn**: study system design concepts through short cards.
-   **Guided**: walk through full HLD problems step by step.
-   **Practice**: answer prompts, reveal sample answers, and track weak areas.

* * * * *

**Features**
------------

-   14 structured learning topics
-   71 fundamentals cards
-   23 guided system design solutions
-   23 practice questions
-   Local progress tracking with `localStorage`
-   Export/import progress as JSON
-   PWA/offline support
-   Clean premium UI with responsive mobile layout

* * * * *

**Topics Covered**
------------------

-   Interview Flow
-   Estimation
-   Scaling
-   Caching
-   Databases
-   Distributed Data
-   Async Systems
-   API Protection
-   Reliability
-   API Design
-   Distributed Systems
-   Feeds and Notifications
-   Operations

* * * * *

**Guided Problems**
-------------------

The app includes guided walkthroughs for common HLD questions such as:

-   URL Shortener
-   Rate Limiter
-   News Feed / Instagram Feed
-   Chat System
-   Notification System
-   Search Autocomplete
-   Web Crawler
-   Payment System
-   Leaderboard
-   Maps / Nearby Search
-   YouTube / Video Upload
-   Google Drive / File Storage
-   Distributed Message Queue
-   Metrics Monitoring
-   Digital Wallet
-   Hotel Reservation
-   Stock Exchange / Order Matching

Each guided problem is broken into clear interview steps such as requirements, API design, data model, architecture, scaling, failure handling, and final summary.

* * * * *

**Run Locally**
---------------

Unzip the project and run:

```
python3 -m http.server 8000
```

Open:

```
http://localhost:8000
```

* * * * *

**Project Structure**
---------------------

```
hld-mastery-trainer/
├── index.html
├── styles.css
├── data.js
├── manifest.webmanifest
├── service-worker.js
├── icons/
└── js/
    ├── config.js
    ├── utils.js
    ├── state.js
    ├── content-service.js
    ├── components.js
    ├── views.js
    ├── actions.js
    └── app.js
```

* * * * *

**Important Files**
-------------------

### **`data.js`**

Main content file.

Contains:

```
FUNDAMENTALS
GUIDED_SOLUTIONS
PRACTICE_QUESTIONS
```

Edit this file to add or update learning cards, guided answers, practice prompts, references, quizzes, and diagrams.

### **`styles.css`**

Controls the visual design, spacing, responsive layout, and progress bars.

### **`js/views.js`**

Controls page-level layouts for Learn, Guided, and Practice.

### **`js/components.js`**

Contains reusable UI components like navigation, cards, sidebars, and title blocks.

### **`js/state.js`**

Handles localStorage progress, completion, accuracy, weak tags, and export/import.

* * * * *

**Adding Content**
------------------

### **Add a guided solution**

Add a new object inside `GUIDED_SOLUTIONS` in `data.js`.

```
{
  id: 'design-example-system',
  title: 'Design Example System',
  difficulty: 'medium',
  category: 'Classic HLD',
  tags: ['api', 'database', 'cache'],
  refs: ['Relevant book chapter'],
  steps: [
    {
      name: '1. Frame the problem',
      body: 'Explain the core scope of the system.'
    },
    {
      name: '2. High-level architecture',
      body: 'Describe the main services and data flow.',
      diagram: 'Client → API Service → Cache → Database'
    }
  ],
  summary: 'Short final interview summary.'
}
```

* * * * *

**Guided Layout Rules**
-----------------------

Guided steps follow this style:

```
Step 1: Frame the problem

→ explanation point one
→ explanation point two
```

Progress bar rule:

```
number of bars = number of steps
current step = orange
all other steps = black
```

* * * * *

**Deployment**
--------------

This is a static app.

It can be hosted on:

-   GitHub Pages
-   Netlify
-   Vercel
-   Cloudflare Pages
-   any static hosting provider

No backend is required.
