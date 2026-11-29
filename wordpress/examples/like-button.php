<?php
/**
 * Example: a "Like" button that saves likes without reloading the page.
 * Paste this into your theme's functions.php (or a small plugin).
 *
 * HTML in your template (e.g. single.php):
 *     <button class="like" data-post="<?php the_ID(); ?>">
 *         Like <span class="count"><?php echo (int) get_post_meta( get_the_ID(), 'likes', true ); ?></span>
 *     </button>
 *
 * JavaScript: see like-button.js next to this file.
 */

add_action( 'wp_ajax_my_like_post', 'my_like_post' );        // logged-in users
add_action( 'wp_ajax_nopriv_my_like_post', 'my_like_post' ); // visitors

function my_like_post() {
	nyx_verify_request(); // checks the nonce that nyx.wp.ajax sends

	$post_id = isset( $_POST['post_id'] ) ? absint( $_POST['post_id'] ) : 0;
	if ( ! $post_id || 'publish' !== get_post_status( $post_id ) ) { // only real, published posts
		wp_send_json_error( array( 'message' => 'That post does not exist.' ), 404 );
	}

	$likes = (int) get_post_meta( $post_id, 'likes', true ) + 1;
	update_post_meta( $post_id, 'likes', $likes );

	wp_send_json_success( array( 'likes' => $likes ) );
}

add_action( 'wp_enqueue_scripts', function () {
	wp_enqueue_script(
		'my-like-button',
		get_theme_file_uri( 'js/like-button.js' ),
		array( 'nyx' ), // load Nyx first
		'1.0',
		true
	);
} );
