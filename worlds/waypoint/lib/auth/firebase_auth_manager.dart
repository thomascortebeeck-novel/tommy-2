import 'package:firebase_auth/firebase_auth.dart' as fb_auth;
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:waypoint/auth/auth_manager.dart';
import 'package:waypoint/auth/auth_exception.dart';
import 'package:waypoint/firebase_options.dart';
import 'package:waypoint/models/user_model.dart';
import 'package:waypoint/services/user_service.dart';
import 'package:waypoint/utils/logger.dart';

/// Firebase implementation of AuthManager
class FirebaseAuthManager extends AuthManager with EmailSignInManager, GoogleSignInManager {
  final fb_auth.FirebaseAuth _auth = fb_auth.FirebaseAuth.instance;
  final UserService _userService = UserService();

  /// Get current Firebase user
  fb_auth.User? get currentFirebaseUser => _auth.currentUser;

  /// Get current user ID
  String? get currentUserId => _auth.currentUser?.uid;

  /// Stream of auth state changes
  Stream<fb_auth.User?> get authStateChanges => _auth.authStateChanges();

  /// Convert Firebase user to UserModel
  Future<UserModel?> _getCurrentUserModel() async {
    final fbUser = _auth.currentUser;
    if (fbUser == null) return null;
    return await _userService.getUserById(fbUser.uid);
  }

  bool _showPlaceholderDialog(BuildContext context) {
    if (!DefaultFirebaseOptions.isPlaceholder) return false;
    if (!context.mounted) return true;
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Firebase config needed'),
        content: const Text(
          'Sign-in needs your Firebase config in this project. From the project root run:\n\ndart run flutterfire_cli:flutterfire configure\n\nThen restart the app. This writes your Firebase project config to lib/firebase_options.dart.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
    return true;
  }

  @override
  Future<UserModel?> signInWithEmail(
    BuildContext context,
    String email,
    String password,
  ) async {
    if (_showPlaceholderDialog(context)) return null;
    try {
      final credential = await _auth.signInWithEmailAndPassword(
        email: email,
        password: password,
      );
      
      if (credential.user != null) {
        return await _userService.getUserById(credential.user!.uid);
      }
      throw AuthException('Sign in failed. Please try again.');
    } on fb_auth.FirebaseAuthException catch (e) {
      debugPrint('Sign in error: ${e.code} - ${e.message}');
      final errorMessage = _getAuthErrorMessage(e.code);
      throw AuthException(errorMessage, e.code);
    } catch (e) {
      debugPrint('Sign in error: $e');
      if (e is AuthException) {
        rethrow;
      }
      throw AuthException('Sign in failed. Please try again.');
    }
  }

  @override
  Future<UserModel?> createAccountWithEmail(
    BuildContext context,
    String email,
    String password, {
    required String firstName,
    required String lastName,
    required bool agreedToTerms,
    required bool marketingOptIn,
  }) async {
    if (_showPlaceholderDialog(context)) return null;
    try {
      final credential = await _auth.createUserWithEmailAndPassword(
        email: email,
        password: password,
      );
      
      if (credential.user != null) {
        // Update display name in Firebase Auth
        final displayName = '$firstName $lastName'.trim();
        await credential.user!.updateDisplayName(displayName);
        
        // Create user document in Firestore
        final user = UserModel(
          id: credential.user!.uid,
          email: email,
          displayName: displayName,
          firstName: firstName,
          lastName: lastName,
          agreedToTerms: agreedToTerms,
          marketingOptIn: marketingOptIn,
          emailVerified: false,
          createdAt: DateTime.now(),
          updatedAt: DateTime.now(),
        );
        
        await _userService.createUser(user);
        
        return user;
      }
      throw AuthException('Failed to create account. Please try again.');
    } on fb_auth.FirebaseAuthException catch (e) {
      debugPrint('Create account error: ${e.code} - ${e.message}');
      final errorMessage = _getAuthErrorMessage(e.code);
      throw AuthException(errorMessage, e.code);
    } catch (e) {
      debugPrint('Create account error: $e');
      if (e is AuthException) {
        rethrow;
      }
      throw AuthException('Failed to create account. Please try again.');
    }
  }

  @override
  bool get isEmailVerified => _auth.currentUser?.emailVerified ?? false;

  @override
  Future<void> sendEmailVerification(BuildContext context) async {
    try {
      final user = _auth.currentUser;
      if (user != null && !user.emailVerified) {
        await user.sendEmailVerification();
        _showSuccessSnackBar(context, 'Verification email sent to ${user.email}');
      }
    } on fb_auth.FirebaseAuthException catch (e) {
      debugPrint('Send verification error: ${e.code} - ${e.message}');
      _showErrorSnackBar(context, _getAuthErrorMessage(e.code));
    } catch (e) {
      debugPrint('Send verification error: $e');
      _showErrorSnackBar(context, 'Failed to send verification email');
    }
  }

  @override
  Future<void> resendEmailVerification(BuildContext context) async {
    await sendEmailVerification(context);
  }

  /// Reload current user to check for email verification status
  Future<bool> reloadUserAndCheckVerification() async {
    try {
      await _auth.currentUser?.reload();
      final verified = _auth.currentUser?.emailVerified ?? false;
      
      // Update Firestore if verified
      if (verified && _auth.currentUser != null) {
        await _userService.updateEmailVerificationStatus(_auth.currentUser!.uid, true);
      }
      
      return verified;
    } catch (e) {
      debugPrint('Failed to reload user: $e');
      return false;
    }
  }

  /// Web client ID from Firebase Console (Authentication → Sign-in method → Google).
  /// Used on iOS/Android for google_sign_in serverClientId; not needed for web (signInWithPopup).
  static String get _googleSignInWebClientId =>
      const String.fromEnvironment('GOOGLE_SIGN_IN_WEB_CLIENT_ID', defaultValue: '');

  @override
  Future<UserModel?> signInWithGoogle(BuildContext context) async {
    if (_showPlaceholderDialog(context)) return null;
    try {
      fb_auth.UserCredential credential;
      if (kIsWeb) {
        credential = await _auth.signInWithPopup(fb_auth.GoogleAuthProvider());
      } else {
        final webClientId = _googleSignInWebClientId.trim();
        if (webClientId.isEmpty) {
          Log.w('Auth', 'Google Sign-In: GOOGLE_SIGN_IN_WEB_CLIENT_ID not set. Add it from Firebase Console → Authentication → Google → Web client ID (dart-define or .env).');
          _showErrorSnackBar(context, 'Google Sign-In is not configured. Contact support.');
          return null;
        }
        final googleSignIn = GoogleSignIn.instance;
        await googleSignIn.initialize(serverClientId: webClientId);
        GoogleSignInAccount googleUser;
        try {
          googleUser = await googleSignIn.authenticate();
        } on GoogleSignInException catch (e) {
          if (e.code == GoogleSignInExceptionCode.canceled && context.mounted) {
            _showErrorSnackBar(context, 'Google sign-in was cancelled.');
          }
          return null;
        }
        final GoogleSignInAuthentication googleAuth = await googleUser.authentication;
        final idToken = googleAuth.idToken;
        if (idToken == null) {
          Log.e('Auth', 'Google Sign-In: no idToken');
          if (context.mounted) _showErrorSnackBar(context, 'Google sign-in failed. Please try again.');
          return null;
        }
        final authCredential = fb_auth.GoogleAuthProvider.credential(idToken: idToken);
        credential = await _auth.signInWithCredential(authCredential);
        await googleSignIn.disconnect();
      }
      final user = credential.user;
      if (user == null) {
        if (context.mounted) _showErrorSnackBar(context, 'Sign in failed. Please try again.');
        return null;
      }
      await _ensureFirestoreUserFromFirebaseUser(user);
      if (!context.mounted) return null;
      return await _userService.getUserById(user.uid);
    } on fb_auth.FirebaseAuthException catch (e) {
      Log.e('Auth', 'Google sign-in error: ${e.code}', e);
      final msg = _getAuthErrorMessage(e.code);
      if (context.mounted) _showErrorSnackBar(context, msg);
      return null;
    } catch (e, stack) {
      Log.e('Auth', 'Google sign-in error', e, stack);
      if (context.mounted) {
        _showErrorSnackBar(context, 'Google sign-in failed. Please try again.');
      }
      return null;
    }
  }

  /// Creates or updates Firestore user doc after Google (or any federated) sign-in.
  Future<void> _ensureFirestoreUserFromFirebaseUser(fb_auth.User fbUser) async {
    final existing = await _userService.getUserById(fbUser.uid);
    if (existing != null) return;
    final displayName = fbUser.displayName ?? fbUser.email ?? 'User';
    final parts = displayName.split(RegExp(r'\s+'));
    final firstName = parts.isNotEmpty ? parts.first : null;
    final lastName = parts.length > 1 ? parts.sublist(1).join(' ') : null;
    final user = UserModel(
      id: fbUser.uid,
      email: fbUser.email ?? '',
      displayName: displayName,
      firstName: firstName,
      lastName: lastName,
      photoUrl: fbUser.photoURL,
      agreedToTerms: true,
      marketingOptIn: false,
      emailVerified: fbUser.emailVerified,
      createdAt: DateTime.now(),
      updatedAt: DateTime.now(),
    );
    await _userService.createUser(user);
  }

  @override
  Future<void> signOut() async {
    try {
      await _auth.signOut();
    } catch (e) {
      debugPrint('Sign out error: $e');
      rethrow;
    }
  }

  @override
  Future<void> deleteUser(BuildContext context) async {
    try {
      final user = _auth.currentUser;
      if (user != null) {
        await user.delete();
      }
    } on fb_auth.FirebaseAuthException catch (e) {
      debugPrint('Delete user error: ${e.code} - ${e.message}');
      _showErrorSnackBar(context, _getAuthErrorMessage(e.code));
      rethrow;
    } catch (e) {
      debugPrint('Delete user error: $e');
      _showErrorSnackBar(context, 'An unexpected error occurred');
      rethrow;
    }
  }

  @override
  Future<void> updateEmail({
    required String email,
    required BuildContext context,
  }) async {
    try {
      final user = _auth.currentUser;
      if (user != null) {
        await user.verifyBeforeUpdateEmail(email);
        _showSuccessSnackBar(context, 'Verification email sent to $email');
      }
    } on fb_auth.FirebaseAuthException catch (e) {
      debugPrint('Update email error: ${e.code} - ${e.message}');
      _showErrorSnackBar(context, _getAuthErrorMessage(e.code));
      rethrow;
    } catch (e) {
      debugPrint('Update email error: $e');
      _showErrorSnackBar(context, 'An unexpected error occurred');
      rethrow;
    }
  }

  @override
  Future<void> resetPassword({
    required String email,
    required BuildContext context,
  }) async {
    try {
      await _auth.sendPasswordResetEmail(email: email);
      _showSuccessSnackBar(context, 'Password reset email sent to $email');
    } on fb_auth.FirebaseAuthException catch (e) {
      debugPrint('Reset password error: ${e.code} - ${e.message}');
      _showErrorSnackBar(context, _getAuthErrorMessage(e.code));
      rethrow;
    } catch (e) {
      debugPrint('Reset password error: $e');
      _showErrorSnackBar(context, 'An unexpected error occurred');
      rethrow;
    }
  }

  /// Get user-friendly error message from Firebase auth error code
  String _getAuthErrorMessage(String code) {
    switch (code) {
      case 'user-not-found':
        return 'No user found with this email';
      case 'wrong-password':
        return 'Incorrect password';
      case 'email-already-in-use':
        return 'An account already exists with this email';
      case 'invalid-email':
        return 'Invalid email address';
      case 'weak-password':
        return 'Password is too weak';
      case 'network-request-failed':
        return 'Network error. Please check your connection';
      case 'too-many-requests':
        return 'Too many attempts. Please try again later';
      case 'requires-recent-login':
        return 'Please log in again to perform this action';
      default:
        return 'Authentication error: $code';
    }
  }

  /// Show error snackbar
  void _showErrorSnackBar(BuildContext context, String message) {
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: Colors.red,
      ),
    );
  }

  /// Show success snackbar
  void _showSuccessSnackBar(BuildContext context, String message) {
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: Colors.green,
      ),
    );
  }
}
