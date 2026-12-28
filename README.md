# 🎡 Wheel of Names

A modern, responsive **Wheel of Names** web app with a soft pastel design. Type in a list of names, spin the wheel, and get a random winner with a celebration.

It is plain HTML, CSS and JavaScript, with **no backend, no build step and no external libraries**. That means it can be hosted for free on **GitHub Pages**, and anyone with the link can use it without a GitHub account.

---

## ✨ Features

| | |
|---|---|
| **Spinning wheel** | Canvas-drawn wheel with one coloured segment per name. It spins fast, slows down smoothly and stops exactly on the winner. A pointer at the top "flicks" on each segment, with optional tick sounds. |
| **Fair random draw** | The winner comes from the browser's **cryptographic random generator** (`crypto.getRandomValues`) with rejection sampling, so every name has exactly the same chance. The wheel is then animated to land on that name, and the winner shown is read back from the wheel's final position, so the two always match. |
| **Celebration** | A winner pop-up with a rotating sunburst, confetti in the wheel's colors and a short fanfare. The winning segment stays highlighted. |
| **Color schemes** | Pastel by default. The **Colors** tab offers 6 pastel schemes (Soft Pastel, Sorbet, Ocean Mist, Spring Garden, Lavender Dusk, Peach & Sage), 2 bold ones (Retro, Vivid) and **My colors**, a custom scheme where you can change, add (up to 12) or remove colors. The whole interface (buttons, tabs, pointer, background) adapts to the selected scheme. The choice is saved in the browser. |
| **Auto-remove winner** | By default the winner leaves the wheel after the pop-up closes, so nobody is picked twice. Use **Keep on wheel** in the pop-up, or turn the option off. |
| **Names stay saved** | Removed winners are only hidden for the current visit (struck through in the list). The saved list stays complete: **Restore all** puts everyone back straight away, and the next visit starts with the full list. |
| **Manage names** | Add one name (Enter), or paste several lines at once. Click a name to edit it, use 🗑 to remove it, or use **Bulk edit** to change everything as text. **Shuffle**, **Sort** and **Clear** are also available. |
| **Several saved lists** | The **Lists** tab keeps every list you create, most recently used first. Click a list to load it, or ➕ to add its names to the current wheel. You can rename, duplicate or delete lists. Everything is saved automatically in the browser. |
| **Winners history** | The 🏆 **Winners** button in the header (or a click on *Last winner*) opens every past winner with the list name and time. It can be copied to the clipboard or cleared. |
| **Share link** | **Share** copies a URL that contains the current list, so a colleague who opens it gets the same names. |
| **Responsive & accessible** | Works on desktop, tablet and phone. Keyboard friendly (press **Space** to spin), with screen-reader announcements and support for *reduced motion*. |

---

## 🚀 Using the app

1. Type a name in **Add a name…** and press **Enter** (or paste a column of names from Excel/Teams).
2. Click the wheel, the **SPIN** button, or press **Space**.
3. The winner appears in a pop-up. Click **Continue** to remove them from the wheel, or **Keep on wheel** to leave them in.
4. When everyone has been picked, click **Restore all** to start again.
5. Use the **Lists** tab to switch between teams or groups.
6. Use the **Colors** tab to pick a color scheme, or create your own under **Edit my colors**: click a circle to change a color, **+ Add color** to add one, or **Copy selected scheme** to start from an existing scheme.
7. Click 🏆 **Winners** in the header to see the history of winners.

> **Where is my data?** Lists, settings and winners are stored in your browser's `localStorage` on your own device. Nothing is sent to a server. Each colleague has their own lists. To give someone a list, use **Share**.

---

## 📁 Project structure

```
wheel-of-names/
├── index.html        # Page structure (header, wheel, side panel, dialogs)
├── css/
│   └── style.css     # All styles, responsive layout, animations
├── js/
│   ├── random.js     # Unbiased cryptographic random numbers + shuffle
│   ├── storage.js    # Safe localStorage / sessionStorage helpers
│   ├── themes.js     # Color schemes + automatic accent colors for the interface
│   ├── sound.js      # Tick & fanfare synthesized with Web Audio (no audio files)
│   ├── confetti.js   # Lightweight confetti particle system
│   ├── wheel.js      # Wheel drawing (canvas) + spin animation
│   └── app.js        # App state, UI rendering and event handling
├── .nojekyll         # Tells GitHub Pages to serve files as-is
└── README.md
```

All paths are **relative** (`css/style.css`, `js/app.js`), so the site works at `https://<user>.github.io/<repository>/` as well as at a custom domain.

---

## 🌐 Publishing on GitHub Pages

### Option A: in the browser (no Git needed)

1. Sign in to [github.com](https://github.com) and click **New repository** (the **+** at the top right).
2. Name it, for example `wheel-of-names`, choose **Public**, and click **Create repository**.
3. On the new repository page, click **uploading an existing file**.
4. Drag in **the contents** of the `wheel-of-names` folder: `index.html`, `README.md`, `.nojekyll` and the `css` and `js` folders.
   *Tip: `.nojekyll` is a hidden file. If your file explorer hides it, you can skip it. The site works without it.*
5. Click **Commit changes**.
6. Open **Settings → Pages** (left sidebar).
7. Under **Build and deployment → Source**, choose **Deploy from a branch**. Then select branch **`main`**, folder **`/ (root)`**, and click **Save**.
8. Wait about 1 minute and refresh the page. GitHub shows **"Your site is live at `https://<your-username>.github.io/wheel-of-names/`"**.
9. Share that URL with your colleagues. They don't need a GitHub account.

### Option B: with Git on the command line

```bash
cd wheel-of-names
git init
git add .
git commit -m "Wheel of Names"
git branch -M main
git remote add origin https://github.com/<your-username>/wheel-of-names.git
git push -u origin main
```

Then do steps 6–8 above (**Settings → Pages → Deploy from a branch → main / root**).

### Updating the site

Edit or re-upload the files and commit. GitHub Pages republishes automatically within a minute or two. Hard-refresh your browser (**Ctrl+F5** / **Cmd+Shift+R**) to see the change.

> **Private repositories:** GitHub Pages for a *private* repository needs a paid GitHub plan, and on Enterprise it can be limited to signed-in members. For a link anyone can open, use a **public** repository.

---

## 🧪 Running locally

Double-click `index.html`. It works straight from disk. The **Share** link is only useful once the site is online. To test the way GitHub serves it, run a local web server:

```bash
cd wheel-of-names
python3 -m http.server 8000
# then open http://localhost:8000
```

---

## 🛠️ Customising

- **Color schemes:** edit or add entries in `SCHEMES` at the top of `js/themes.js` (`id`, `name`, `group`, `accent`, `colors`). The first scheme is the default. New groups appear automatically in the Colors tab.
- **Example names shown on first visit:** edit `DEFAULT_NAMES` in `js/app.js`.
- **Spin durations offered:** edit the `<select id="durationSelect">` options in `index.html`. Also update the allowed values `[3, 6, 10]` in `normalizeState` in `app.js`.
- **Neutral interface colors and fonts:** edit the CSS variables in `:root` at the top of `css/style.css`. The accent variables are set automatically from the selected scheme.

---

## 🔍 How the draw works (for the curious)

1. On **Spin**, `SecureRandom.int(n)` picks a winner index uniformly from the names still on the wheel.
2. `Wheel.spinTo()` works out the final angle so that a random point inside that segment ends up under the pointer (never on a border). It adds several full turns and animates with an ease-out curve.
3. When the animation ends, the winner is read from the final angle with the same formula used to draw the wheel (`Wheel.indexAt()`). That is what guarantees the name announced is the one under the pointer.

## Browser support

Current versions of Chrome, Edge, Firefox and Safari, on desktop and mobile.
