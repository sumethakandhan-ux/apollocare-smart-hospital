"""Build standalone static bundle in netlify_dist/ for Netlify and GitHub Pages."""
import os
import re
import shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "netlify_dist")


def render_static(template_name: str) -> str:
    path = os.path.join(ROOT, "templates", template_name)
    with open(path, "r", encoding="utf-8") as f:
        html = f.read()

    # Replace Jinja url_for('static', filename='...') with relative ./static/...
    html = re.sub(
        r"\{\{\s*url_for\(\s*'static'\s*,\s*filename='([^']+)'\s*\)\s*\}\}",
        r"./static/\1",
        html,
    )

    # Rewrite internal route links for static file hosting
    html = html.replace('href="/login"', 'href="./login.html"')
    html = html.replace('href="/dashboard?guest=1"', 'href="./dashboard.html?guest=1"')
    html = html.replace('href="/dashboard"', 'href="./dashboard.html"')

    # Inject static_adapter.js right before login.js or app.js
    adapter_tag = '<script src="./static/js/static_adapter.js"></script>\n    '
    html = html.replace(
        '<script src="./static/js/login.js"></script>',
        adapter_tag + '<script src="./static/js/login.js"></script>',
    )
    html = html.replace(
        '<script src="./static/js/app.js"></script>',
        adapter_tag + '<script src="./static/js/app.js"></script>',
    )
    return html


def main():
    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT, exist_ok=True)

    shutil.copytree(os.path.join(ROOT, "static"), os.path.join(OUT, "static"))

    login_html = render_static("login.html")
    dashboard_html = render_static("index.html")

    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f:
        f.write(login_html)
    with open(os.path.join(OUT, "login.html"), "w", encoding="utf-8") as f:
        f.write(login_html)
    with open(os.path.join(OUT, "dashboard.html"), "w", encoding="utf-8") as f:
        f.write(dashboard_html)

    with open(os.path.join(OUT, "_redirects"), "w", encoding="utf-8") as f:
        f.write("/login /login.html 200\n/dashboard /dashboard.html 200\n")

    print(f"Built static bundle at {OUT}")


if __name__ == "__main__":
    main()
