cmake_minimum_required(VERSION 3.10)
project(uranium-node-bridge)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(uranium-node-bridge SHARED src/main/cpp/node-bridge.cpp)

# Headers and the prebuilt libnode.so come from the nodejs-mobile project, fetched by scripts/prepare-node.js.
include_directories(${CMAKE_CURRENT_SOURCE_DIR}/libnode/include/node)

add_library(libnode SHARED IMPORTED)
set_target_properties(libnode PROPERTIES
  IMPORTED_LOCATION ${CMAKE_CURRENT_SOURCE_DIR}/libnode/bin/${ANDROID_ABI}/libnode.so)

find_library(log-lib log)

target_link_libraries(uranium-node-bridge libnode ${log-lib})
target_link_options(uranium-node-bridge PRIVATE -Wl,-z,max-page-size=16384)
