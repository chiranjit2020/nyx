=== Nyx ===
Contributors: Chiranjit Karmakar
Tags: javascript, ajax, rest api, beginner, jquery alternative
Requires at least: 5.0
Tested up to: 6.7
Stable tag: 0.2.0
License: MIT

Friendly JavaScript for WordPress. Nyx explains mistakes in plain English.

== Description ==

Nyx is a small JavaScript library inspired by jQuery and built for learners.

* Works next to jQuery. Nyx never touches `$` or `jQuery`.
* `nyx.wp.ajax("action", data)` talks to admin-ajax.php with the nonce added for you.
* `nyx.wp.get("wp/v2/posts")` talks to the REST API with the REST nonce added for you.
* When WordPress answers `0` or `-1`, a PHP warning breaks the answer, or the REST API returns an error code, Nyx tells you why and how to fix it.
* `nyx.wp.ajax("action", form)` sends a whole form, files included.

== Installation ==

1. Copy the `nyx` folder into `wp-content/plugins/`.
2. Activate "Nyx" under Plugins.
3. Write code in your theme's JS file, or in a Custom HTML block:

    <script>
    nyx(() => {
      nyx(".like").on("click", async (e, button) => {
        const result = await button.busy(nyx.wp.ajax("my_like_post", { post_id: button.data("post") }));
        button.find(".count").text(result.likes);
      });
    });
    </script>

== Load only where needed ==

By default Nyx loads on every page. To load it only for scripts that depend on it:

    add_filter( 'nyx_load_everywhere', '__return_false' );
    wp_enqueue_script( 'my-script', get_theme_file_uri( 'my.js' ), array( 'nyx' ), '1.0', true );

== Page caching ==

Nonces expire after 12 to 24 hours. If a caching plugin serves an old copy of a page, AJAX calls answer -1. Exclude pages that send AJAX requests from the cache, or lower the cache lifetime below 12 hours.
