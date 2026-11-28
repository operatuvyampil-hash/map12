package org.vartovamapradar.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String APP_URL = "https://www.vartovamapradar.duckdns.org/";
    private static final String APP_HOST = "www.vartovamapradar.duckdns.org";
    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(7, 18, 27));
        getWindow().setNavigationBarColor(Color.rgb(7, 18, 27));

        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        CookieManager.getInstance().setAcceptCookie(true);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isAppHost(uri)) return false;
                openExternalUrl(uri);
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showConnectionError();
            }
        });

        webView.setDownloadListener(createDownloadListener());
        loadBundledPage();
    }

    private void loadBundledPage() {
        try (InputStream input = getAssets().open("index.html");
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[16 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            String page = new String(output.toByteArray(), StandardCharsets.UTF_8);
            webView.loadDataWithBaseURL(APP_URL, page, "text/html", "UTF-8", APP_URL);
        } catch (IOException error) {
            showConnectionError();
        }
    }

    private DownloadListener createDownloadListener() {
        return (url, userAgent, contentDisposition, mimeType, contentLength) -> {
            Uri uri = Uri.parse(url);
            if (!"https".equals(uri.getScheme())) {
                Toast.makeText(this, "Можно скачивать только файлы по защищённому HTTPS-соединению.", Toast.LENGTH_LONG).show();
                return;
            }

            DownloadManager.Request request = new DownloadManager.Request(uri);
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) request.addRequestHeader("Cookie", cookie);
            request.addRequestHeader("User-Agent", userAgent);
            request.setMimeType(mimeType);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS,
                    URLUtil.guessFileName(url, contentDisposition, mimeType));

            try {
                DownloadManager manager = getSystemService(DownloadManager.class);
                if (manager == null) throw new IllegalStateException("Download service is unavailable");
                manager.enqueue(request);
                Toast.makeText(this, "Загрузка началась. Файл появится в папке «Загрузки».", Toast.LENGTH_LONG).show();
            } catch (IllegalArgumentException | SecurityException | IllegalStateException error) {
                Toast.makeText(this, "Не удалось начать загрузку файла.", Toast.LENGTH_LONG).show();
            }
        };
    }

    private boolean isAppHost(Uri uri) {
        String host = uri.getHost();
        return "https".equals(uri.getScheme())
                && (APP_HOST.equalsIgnoreCase(host) || "vartovamapradar.duckdns.org".equalsIgnoreCase(host));
    }

    private void openExternalUrl(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException error) {
            Toast.makeText(this, "Не удалось открыть ссылку.", Toast.LENGTH_SHORT).show();
        }
    }

    private void showConnectionError() {
        String page = "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<meta charset='utf-8'><body style='margin:0;background:#07121b;color:#edf4f5;font:16px sans-serif;"
                + "display:grid;place-items:center;height:100vh;text-align:center'><main>"
                + "<h2>Нет подключения к сайту</h2><p>Проверьте интернет и попробуйте ещё раз.</p>"
                + "<a style='color:#ffb547' href='" + APP_URL + "'>Повторить</a></main></body>";
        webView.loadDataWithBaseURL(APP_URL, page, "text/html", "UTF-8", null);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
