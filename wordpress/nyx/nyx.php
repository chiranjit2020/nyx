<?php
/**
 * Plugin Name:       Nyx
 * Description:       Friendly JavaScript for WordPress. Loads nyx.js and connects it to admin-ajax and the REST API, with security nonces set up for you.
 * Version:           0.2.0
 * Requires at least: 5.0
 * Requires PHP:      7.0
 * Author:            Chiranjit Karmakar
 * Author URI:        https://chiranjitkarmakar.com
 * Plugin URI:        https://github.com/chiranjit2020/nyx
 * License:           MIT
 * Text Domain:       nyx
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'NYX_VERSION', '0.2.0' );

/**
 * Register nyx.js and print window.nyxWP before it, so nyx.wp.ajax() and
 * nyx.wp.get() know where to send requests and which nonces to use.
 *
 * Themes and plugins can depend on it:
 *     wp_enqueue_script( 'my-script', get_theme_file_uri( 'my.js' ), array( 'nyx' ), '1.0', true );
 */
function nyx_register_script() {
	wp_register_script(
		'nyx',
		plugins_url( 'nyx.js', __FILE__ ),
		array(),
		NYX_VERSION,
		true // load in the footer, after the page content
	);

	$config = array(
		'ajaxUrl'   => admin_url( 'admin-ajax.php' ),
		'restUrl'   => esc_url_raw( rest_url() ),
		'nonce'     => wp_create_nonce( 'nyx' ),
		'restNonce' => wp_create_nonce( 'wp_rest' ),
	);

	wp_add_inline_script( 'nyx', 'window.nyxWP = ' . wp_json_encode( $config ) . ';', 'before' );

	/**
	 * Load Nyx on every page so it works in Custom HTML blocks and theme
	 * files without extra setup. Turn this off to load it only where a
	 * script lists 'nyx' as a dependency:
	 *     add_filter( 'nyx_load_everywhere', '__return_false' );
	 */
	if ( apply_filters( 'nyx_load_everywhere', true ) ) {
		wp_enqueue_script( 'nyx' );
	}
}
add_action( 'wp_enqueue_scripts', 'nyx_register_script', 5 );
add_action( 'admin_enqueue_scripts', 'nyx_register_script', 5 );

/**
 * Helper for your own AJAX handlers: checks the nonce Nyx sends.
 * Returns true, or stops with -1 (Nyx explains that error in the console).
 *
 *     function my_like_post() {
 *         nyx_verify_request();
 *         wp_send_json_success( array( 'likes' => 5 ) );
 *     }
 */
function nyx_verify_request() {
	return check_ajax_referer( 'nyx', 'nonce' );
}
