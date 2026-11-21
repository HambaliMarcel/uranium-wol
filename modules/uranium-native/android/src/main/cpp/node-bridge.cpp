#include <jni.h>
#include <cstdlib>
#include <cstring>
#include <pthread.h>
#include <unistd.h>
#include <android/log.h>

#include "node.h"

// Redirect Node's stdout/stderr to logcat (tag "UraniumNode") so it can be debugged with `adb logcat -s UraniumNode`.
struct LogPipe {
  int fds[2];
  int priority;
  pthread_t thread;
};

static LogPipe g_stdout = {{-1, -1}, ANDROID_LOG_INFO, 0};
static LogPipe g_stderr = {{-1, -1}, ANDROID_LOG_ERROR, 0};

static void* log_thread(void* arg) {
  LogPipe* p = static_cast<LogPipe*>(arg);
  char buf[2048];
  ssize_t n;
  while ((n = read(p->fds[0], buf, sizeof(buf) - 1)) > 0) {
    if (buf[n - 1] == '\n') --n;
    buf[n] = 0;
    __android_log_write(p->priority, "UraniumNode", buf);
  }
  return nullptr;
}

static int redirect(LogPipe* p, FILE* stream, int target_fd) {
  setvbuf(stream, nullptr, _IONBF, 0);
  if (pipe(p->fds) != 0) return -1;
  dup2(p->fds[1], target_fd);
  if (pthread_create(&p->thread, nullptr, log_thread, p) != 0) return -1;
  pthread_detach(p->thread);
  return 0;
}

// Blocks until Node exits, so call it from a dedicated Java thread. Node can only be started once per process.
extern "C" JNIEXPORT jint JNICALL
Java_expo_modules_uraniumnative_NodeRuntime_startNodeWithArguments(JNIEnv* env, jobject /* thiz */, jobjectArray arguments) {
  const jsize argc = env->GetArrayLength(arguments);

  // libuv requires all argv strings to be in one contiguous block.
  size_t total = 0;
  for (jsize i = 0; i < argc; i++) {
    jstring s = static_cast<jstring>(env->GetObjectArrayElement(arguments, i));
    const char* c = env->GetStringUTFChars(s, nullptr);
    total += strlen(c) + 1;
    env->ReleaseStringUTFChars(s, c);
    env->DeleteLocalRef(s);
  }

  char* block = static_cast<char*>(calloc(total + 1, 1));
  char** argv = static_cast<char**>(calloc(argc + 1, sizeof(char*)));
  char* cur = block;
  for (jsize i = 0; i < argc; i++) {
    jstring s = static_cast<jstring>(env->GetObjectArrayElement(arguments, i));
    const char* c = env->GetStringUTFChars(s, nullptr);
    size_t len = strlen(c);
    memcpy(cur, c, len);
    argv[i] = cur;
    cur += len + 1;
    env->ReleaseStringUTFChars(s, c);
    env->DeleteLocalRef(s);
  }

  redirect(&g_stdout, stdout, STDOUT_FILENO);
  redirect(&g_stderr, stderr, STDERR_FILENO);

  return node::Start(static_cast<int>(argc), argv);
}
