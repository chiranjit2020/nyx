// Like button, using Nyx. Works next to jQuery: Nyx never uses $.
nyx(() => {
  nyx(".like").on("click", async (event, button) => {
    try {
      const result = await button.busy(
        nyx.wp.ajax("my_like_post", { post_id: button.data("post") }),
        "Saving…"
      );
      button.find(".count").text(result.likes);
      button.pulse();
    } catch (error) {
      // Nyx already explained the problem in the console. Show something simple to the visitor.
      nyx.toast(error.message, "error");
    }
  });

  // Bonus: show the five latest posts from the REST API
  const list = nyx("#latest-posts");
  if (list.exists()) {
    nyx.wp.posts({ per_page: 5, _fields: "title,link" }).then((posts) => {
      list.html(posts.map((p) => `<li><a href="${p.link}">${p.title.rendered}</a></li>`).join(""));
    });
  }
});
