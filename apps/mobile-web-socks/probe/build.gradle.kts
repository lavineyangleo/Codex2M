plugins { id("org.jetbrains.kotlin.jvm") }
kotlin { jvmToolchain(21) }
sourceSets {
    main {
        kotlin.srcDirs("../app/src/main/java", "src/main/kotlin")
        kotlin.include("**/core/**", "**/infra/socks-*", "**/infra/forwarder-*", "**/infra/pairing-*", "**/infra/update-*", "**/probe/**")
    }
}
dependencies { implementation("com.google.zxing:core:3.4.1") }
tasks.register<JavaExec>("run") {
    classpath = sourceSets.main.get().runtimeClasspath
    mainClass.set("com.codexbridge.websocks.probe.TunnelProbe")
    standardInput = System.`in`
}
tasks.register<Jar>("transportProbe") {
    dependsOn("classes")
    archiveFileName.set("transport-probe-v36.jar")
    duplicatesStrategy = DuplicatesStrategy.EXCLUDE
    manifest { attributes["Main-Class"] = "com.codexbridge.websocks.probe.TunnelProbe" }
    from(sourceSets.main.get().output)
    from(configurations.runtimeClasspath.get().map { if (it.isDirectory) it else zipTree(it) })
}
